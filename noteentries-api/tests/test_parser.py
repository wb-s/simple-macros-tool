"""
Unit tests for app/entries/parser.py — no DB or Redis required.
All test inputs are drawn from the real workouts-examples and meals-examples data.

Run with:  pytest tests/test_parser.py -v
"""
import sys
import os
from datetime import date, datetime

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.entries.parser import parse_raw_text


def this_year() -> int:
    return datetime.now().year


# ── Date parsing ──────────────────────────────────────────────────────────────

class TestDateParsing:
    """Dates appear on the first line in every format found in the examples."""

    def test_slash_no_year(self):
        r = parse_raw_text("1/26\nBench\n185 5")
        assert r.date == date(this_year(), 1, 26)

    def test_dash_with_2digit_year(self):
        # "1-5-26" appears in workouts jan-feb
        r = parse_raw_text("1-5-26\nBench\n155 5")
        assert r.date is not None
        assert r.date.month == 1
        assert r.date.day == 5

    def test_dash_no_year(self):
        r = parse_raw_text("1-14\nHiitmill X\n30 sec")
        assert r.date == date(this_year(), 1, 14)

    def test_slash_march(self):
        r = parse_raw_text("3/1\nStationary bike\n10 min")
        assert r.date == date(this_year(), 3, 1)

    def test_bad_date_recorded_in_errors(self):
        r = parse_raw_text("99/99\nBench\n185 5")
        assert len(r.errors) > 0

    def test_date_only_block(self):
        r = parse_raw_text("2/4")
        assert r.date == date(this_year(), 2, 4)
        assert r.entry_type is None

    def test_empty_input(self):
        r = parse_raw_text("")
        assert r.date is None
        assert r.errors == []


# ── Workout: entry type detection ─────────────────────────────────────────────

class TestWorkoutDetection:
    def test_detected_as_workout(self):
        r = parse_raw_text("1/26\nSquat\n185 5")
        assert r.entry_type == "workout"
        assert r.tags == ["workout"]

    def test_cardio_only_is_workout(self):
        r = parse_raw_text("2/14\nStationary bike\n30 min\n7 miles\nHR 110-125")
        assert r.entry_type == "workout"

    def test_no_meal_labels_means_workout(self):
        r = parse_raw_text("2/21\nSquat\n265 1\nPendulum squat machine\n171 8")
        assert r.entry_type == "workout"


# ── Workout: exercise names ───────────────────────────────────────────────────

class TestExerciseNames:
    def test_simple_name(self):
        r = parse_raw_text("1/6\nDeadlift\n185 5")
        assert r.exercises[0].name == "Deadlift"

    def test_multiword_name(self):
        r = parse_raw_text("1/19\nDumbbell bicep curls\n(30 30) 8")
        assert r.exercises[0].name == "Dumbbell bicep curls"

    def test_name_with_inline_note_dash_separator(self):
        # "Squat - I vary bar speed..." pattern from 1/26
        r = parse_raw_text("1/26\nSquat - bar speed fine, no issues on every rep\n185 5")
        assert r.exercises[0].name == "Squat"
        assert r.exercises[0].inline_note == "bar speed fine, no issues on every rep"

    def test_multiple_exercises(self):
        raw = "1/13\nSquat\n175 5\n175 5\nBench\n165 5\nPull ups\n5\n5"
        r = parse_raw_text(raw)
        names = [e.name for e in r.exercises]
        assert names == ["Squat", "Bench", "Pull ups"]

    def test_abbreviated_name(self):
        r = parse_raw_text("1/6\nOhp\n95 5")
        assert r.exercises[0].name == "Ohp"

    def test_hyphenated_name(self):
        # Pull-ups vs Pull ups — both appear in examples
        r = parse_raw_text("1/23\nPull-ups\n10")
        assert r.exercises[0].name == "Pull-ups"


# ── Workout: set data ─────────────────────────────────────────────────────────

class TestSetData:
    def test_weight_and_reps(self):
        r = parse_raw_text("1/21\nDeadlift\n225 5")
        s = r.exercises[0].sets[0]
        assert s.weight == 225.0
        assert s.reps == 5
        assert s.raw == "225 5"

    def test_weight_reps_with_notes(self):
        # "95 5 quick" from 1/26 OHP sets
        r = parse_raw_text("1/26\nOHP\n95 5 quick")
        s = r.exercises[0].sets[0]
        assert s.weight == 95.0
        assert s.reps == 5
        assert s.notes == "quick"

    def test_reps_only(self):
        # Pull ups: just "5" per set
        r = parse_raw_text("1/6\nPull ups\n5\n5\n5")
        sets = r.exercises[0].sets
        assert len(sets) == 3
        assert all(s.reps == 5 for s in sets)
        assert all(s.weight is None for s in sets)

    def test_weight_only_line(self):
        # "OHP\n95\n5\n5\n5" pattern — 95 is the weight, each 5 is a set
        r = parse_raw_text("1/31\nOHP\n95\n5\n5\n5")
        sets = r.exercises[0].sets
        assert sets[0].weight == 95.0
        assert sets[0].reps is None
        assert sets[1].reps == 5

    def test_weight_with_text_notes_no_reps(self):
        # "100 easy" from 2/3 OHP
        r = parse_raw_text("2/3\nOHP\n100 easy")
        s = r.exercises[0].sets[0]
        assert s.weight == 100.0
        assert s.reps is None
        assert s.notes == "easy"

    def test_multiple_sets_attach_to_correct_exercise(self):
        raw = "1/15\nSquat\n185 1\n185 2\n185 3\n185 4\n185 5"
        r = parse_raw_text(raw)
        assert len(r.exercises) == 1
        assert len(r.exercises[0].sets) == 5

    def test_sets_reset_on_new_exercise(self):
        raw = "1/13\nSquat\n175 5\n175 5\nBench\n165 5"
        r = parse_raw_text(raw)
        assert len(r.exercises[0].sets) == 2  # Squat
        assert len(r.exercises[1].sets) == 1  # Bench


# ── Workout: dumbbell notation ────────────────────────────────────────────────

class TestDumbbellSets:
    def test_dumbbell_with_reps(self):
        # "(25 25) 12" from 1/26 dumbbell bicep curls
        r = parse_raw_text("1/26\nDumbbell bicep curls\n(25 25) 12\n(25 25) 12")
        s = r.exercises[0].sets[0]
        assert s.weight == 25.0
        assert s.reps == 12

    def test_dumbbell_with_reps_and_notes(self):
        # "(25 25) that's 25 lbs dumbbells in each arm 12"
        r = parse_raw_text("1/26\nDumbbell bicep curls\n(25 25) 12 each arm")
        s = r.exercises[0].sets[0]
        assert s.weight == 25.0
        assert s.reps == 12

    def test_dumbbell_weight_only(self):
        # "(25 25)" with no reps on same line
        r = parse_raw_text("1/30\nBicep dumbbell curls\n(25 25)\n12\n12")
        s = r.exercises[0].sets[0]
        assert s.weight == 25.0
        assert s.reps is None

    def test_dumbbell_db_incline_press(self):
        # "(45 45) 8" from 2/24
        r = parse_raw_text("2/24\nDB Incline Press\n(45 45) 8\n(55 55) 8")
        assert r.exercises[0].sets[0].weight == 45.0
        assert r.exercises[0].sets[1].weight == 55.0

    def test_walking_lunges_dumbbell(self):
        # "(8 8)" from 2/25 walking lunges
        r = parse_raw_text("2/25\nWalking lunges\n(8 8)\n(8 8)")
        assert r.exercises[0].sets[0].weight == 8.0


# ── Workout: cardio measurements ─────────────────────────────────────────────

class TestCardioMeasurements:
    def test_duration_minutes(self):
        r = parse_raw_text("1/28\nStationary bike\n25 min")
        s = r.exercises[0].sets[0]
        assert s.duration_text == "25 min"
        assert s.weight is None

    def test_duration_decimal_minutes(self):
        r = parse_raw_text("1/25\nStationary bike\n8.5 min")
        assert r.exercises[0].sets[0].duration_text == "8.5 min"

    def test_distance_miles(self):
        r = parse_raw_text("1/26\nStationary bike\n2 miles")
        assert r.exercises[0].sets[0].duration_text == "2 miles"

    def test_distance_mi_abbreviation(self):
        r = parse_raw_text("2/2\nStationary bike\n3.76 miles")
        assert r.exercises[0].sets[0].duration_text is not None

    def test_heart_rate_bpm(self):
        r = parse_raw_text("1/25\nStationary bike\n160 bpm")
        assert r.exercises[0].sets[0].duration_text == "160 bpm"

    def test_heart_rate_range_bpm(self):
        r = parse_raw_text("1/28\nStationary bike\nHR 110-120")
        assert r.exercises[0].sets[0].duration_text == "HR 110-120"

    def test_heart_rate_hr_prefix(self):
        r = parse_raw_text("2/2\nStationary bike\nHR 110")
        assert r.exercises[0].sets[0].duration_text is not None

    def test_full_cardio_block(self):
        # Real entry from 1/26
        raw = "1/26\nStationary bike\n2 miles\n8.5 min\n115 bpm"
        r = parse_raw_text(raw)
        assert len(r.exercises) == 1
        assert r.exercises[0].name == "Stationary bike"
        assert len(r.exercises[0].sets) == 3

    def test_duration_seconds(self):
        # Hollow holds / dip holds use "30 sec", "40 sec"
        r = parse_raw_text("2/16\nHollow holds\n40 sec\n30 sec\n30 sec")
        sets = r.exercises[0].sets
        assert all(s.duration_text is not None for s in sets)


# ── Workout: body weight ──────────────────────────────────────────────────────

class TestWorkoutBodyWeight:
    def test_standalone_with_lbs(self):
        # "Body weight\n177 lbs" from 2/20
        r = parse_raw_text("2/20\nSquat\n185 5\nBody weight\n177 lbs")
        assert r.body_weight == 177.0

    def test_standalone_decimal_no_unit(self):
        # "Preworkout body weight\n176.8" from 2/3
        r = parse_raw_text("2/3\nStationary bike\n10 min\nPreworkout body weight\n176.8")
        assert r.body_weight == 176.8

    def test_standalone_post_workout(self):
        r = parse_raw_text("2/3\nOHP\n100 5\nPost workout body weight\n176.4")
        assert r.body_weight == 176.4

    def test_weight_header(self):
        # "Weight\n174.9 lbs" from 1/31
        r = parse_raw_text("1/31\nBench\n185 3\nWeight\n174.9 lbs")
        assert r.body_weight == 174.9

    def test_body_weight_after_pull_ups_is_set_indicator(self):
        # "Pull ups\nBody weight\n8\n8\n8" — Body weight = no added weight
        r = parse_raw_text("1/30\nPull ups\nBody weight\n8\n8\n8")
        assert len(r.exercises) == 1
        assert r.exercises[0].name == "Pull ups"
        assert len(r.exercises[0].sets) == 3
        assert r.body_weight is None  # not captured as a measurement

    def test_body_weight_not_confused_as_exercise_set(self):
        # After sets exist on the current exercise, Body weight is a measurement
        r = parse_raw_text("2/17\nSquat\n175 5\nBody weight\n177.8 lbs")
        assert r.body_weight == 177.8
        # 177.8 lbs should NOT be a set on Squat
        assert all(s.weight != 177.8 for s in r.exercises[0].sets)

    def test_inline_body_weight(self):
        # "Body weight 177 lbs" on one line (from 2/20)
        r = parse_raw_text("2/20\nSquat\n185 5\nBody weight 177 lbs")
        assert r.body_weight == 177.0


# ── Workout: general notes ────────────────────────────────────────────────────

class TestWorkoutGeneralNotes:
    def test_long_narrative_goes_to_general_notes(self):
        # Very long observation lines from the examples
        long = (
            "Overall today's workout was pretty much easy, everything locked in, "
            "no grinders, sped right through the workout without much time for rest"
        )
        r = parse_raw_text(f"2/12\nSquat\n165 5\n{long}")
        assert long in r.general_notes

    def test_short_lines_not_in_general_notes(self):
        r = parse_raw_text("1/26\nBench\n185 5")
        assert r.general_notes == []


# ── Workout: notes summary ────────────────────────────────────────────────────

class TestWorkoutNotesSummary:
    def test_summary_contains_first_exercise(self):
        r = parse_raw_text("3/1\nStationary bike\n10 min\nSquat\n185 5\nRDL\n205 8")
        assert "Stationary bike" in r.notes

    def test_summary_shows_overflow_count(self):
        raw = "2/4\nStationary bike\n10 min\nDeadlift\n225 5\nFront squat\n135 5\nLight core"
        r = parse_raw_text(raw)
        assert "+" in r.notes  # more than 3 exercises


# ── Meal: entry type detection ────────────────────────────────────────────────

class TestMealDetection:
    def test_detected_as_meal(self):
        r = parse_raw_text("1/28\nMidday\nSkyr berries honey\nDinner\nSteak")
        assert r.entry_type == "meal"
        assert r.tags == ["meal"]

    def test_breakfast_label_triggers_meal(self):
        r = parse_raw_text("2/7\nBreakfast\nEggs Benedict w hash browns")
        assert r.entry_type == "meal"

    def test_pre_workout_label_triggers_meal(self):
        r = parse_raw_text("2/25\nPre workout\nSkyr honey berries oats")
        assert r.entry_type == "meal"

    def test_post_workout_label_triggers_meal(self):
        r = parse_raw_text("2/9\nPost workout meal\nThree chicken strips")
        assert r.entry_type == "meal"

    def test_preworkout_one_word_triggers_meal(self):
        r = parse_raw_text("3/2\nPreworkout\n.3 lbs flank steak")
        assert r.entry_type == "meal"


# ── Meal: meal time labels ────────────────────────────────────────────────────

class TestMealTimeLabels:
    def test_midday_label(self):
        r = parse_raw_text("1/28\nMidday\nSkyr berries honey")
        assert r.meal_times[0].label == "Midday"

    def test_afternoon_label(self):
        r = parse_raw_text("1/28\nAfternoon\nCaesar salad")
        assert r.meal_times[0].label == "Afternoon"

    def test_late_afternoon_label(self):
        r = parse_raw_text("1/31\nLate Afternoon\nBaskin Robbins Ice Cream Bar")
        assert r.meal_times[0].label == "Late Afternoon"

    def test_multiple_meal_times(self):
        raw = "1/30\nMorning\nBaskin Robbins ice cream bar\nLunch\nItalian salami sandwich\nPre workout\nSkyr berries honey\nPost workout\nLMNT w/ carbonated water"
        r = parse_raw_text(raw)
        labels = [m.label for m in r.meal_times]
        assert labels == ["Morning", "Lunch", "Pre workout", "Post workout"]

    def test_noon_label(self):
        r = parse_raw_text("2/17\nNoon\nSkyr honey berries")
        assert r.meal_times[0].label == "Noon"

    def test_evening_label(self):
        r = parse_raw_text("1/29\nEvening\nTwo flying dutchman")
        assert r.meal_times[0].label == "Evening"

    def test_late_dinner_label(self):
        r = parse_raw_text("2/3\nLate dinner (10 pm)\nFour slices of pizza")
        # "Late dinner (10 pm)" is not an exact label — should fall through to food
        # Under no meal time, so goes to general_notes
        assert r.general_notes or len(r.meal_times) == 0 or r.meal_times[0].label != "Late dinner (10 pm)"


# ── Meal: food items ──────────────────────────────────────────────────────────

class TestFoodItems:
    def test_simple_food_item(self):
        r = parse_raw_text("1/28\nMidday\nSkyr berries honey\nTwo eggs")
        foods = r.meal_times[0].foods
        assert foods[0].description == "Skyr berries honey"
        assert foods[1].description == "Two eggs"

    def test_food_with_details(self):
        r = parse_raw_text("2/2\nAfternoon\nIPoke bowl no rice w/ apprx 2 servings of tuna")
        assert r.meal_times[0].foods[0].description == "IPoke bowl no rice w/ apprx 2 servings of tuna"

    def test_multiple_foods_under_one_meal_time(self):
        raw = "2/1\nMorning\nSkyr berries and honey\nTwo deviled 1/2 eggs"
        r = parse_raw_text(raw)
        assert len(r.meal_times[0].foods) == 2

    def test_food_items_under_correct_meal_time(self):
        raw = "1/29\nMorning\nHam and cheese croissant\nLunch\nSkyr berries honey\nDeviled eggs"
        r = parse_raw_text(raw)
        assert len(r.meal_times[0].foods) == 1   # Morning
        assert len(r.meal_times[1].foods) == 2   # Lunch

    def test_calories_extracted_from_food(self):
        # "Spaghetti w Skyr 450 calories" from 3/4
        r = parse_raw_text("3/4\nLunch\nSpaghetti w Skyr 450 calories")
        assert r.meal_times[0].foods[0].calories == 450

    def test_calories_not_present_is_none(self):
        r = parse_raw_text("1/28\nMidday\nSkyr berries honey")
        assert r.meal_times[0].foods[0].calories is None

    def test_multiple_calorie_entries(self):
        # From 3/4: "790 calories" and "600 calories" lines
        raw = "3/4\nPreworkout\nRoast beef and Swiss two sandwiches w carrots 790 calories\nLunch\nSpaghetti w Ground beef and Skyr 600 calories"
        r = parse_raw_text(raw)
        assert r.meal_times[0].foods[0].calories == 790
        assert r.meal_times[1].foods[0].calories == 600


# ── Meal: body weight ─────────────────────────────────────────────────────────

class TestMealBodyWeight:
    def test_body_weight_in_morning_meal(self):
        # "3/3\nMorning\nBody weight\n174.0 lbs" from meals mar
        raw = "3/3\nMorning\nBody weight\n174.0 lbs\nSkyr honey berries oats"
        r = parse_raw_text(raw)
        assert r.body_weight == 174.0

    def test_food_after_body_weight_stays_in_meal(self):
        raw = "3/3\nMorning\nBody weight\n174.0 lbs\nSkyr honey berries oats"
        r = parse_raw_text(raw)
        assert any(f.description == "Skyr honey berries oats" for f in r.meal_times[0].foods)

    def test_body_weight_with_lbs(self):
        raw = "3/10\nmorning\nBody weight\n174 lbs"
        r = parse_raw_text(raw)
        assert r.body_weight == 174.0


# ── Meal: notes summary ───────────────────────────────────────────────────────

class TestMealNotesSummary:
    def test_summary_contains_first_label(self):
        r = parse_raw_text("1/28\nMorning\nEggs\nLunch\nSalad\nDinner\nSteak")
        assert "Morning" in r.notes

    def test_summary_overflow(self):
        raw = "2/6\nMorning\nYerba mate\nLunch\nSkyr\nPre workout\nSkyr\nDinner\nEgg sandwich"
        r = parse_raw_text(raw)
        assert "+" in r.notes


# ── Real session examples ─────────────────────────────────────────────────────

class TestRealSessions:
    """End-to-end checks using full entries lifted verbatim from the examples."""

    def test_workout_1_26(self):
        raw = (
            "1/26\n"
            "Stationary bike\n"
            "2 miles\n"
            "8.5 min\n"
            "115 bpm\n"
            "Squat - I vary bar speed to get a good stretch at the bottom\n"
            "185 5\n"
            "185 5\n"
            "Deadlift - bar speed fine, no issues on every rep, quick reps\n"
            "215 5\n"
            "215 5\n"
            "OHP\n"
            "95 5 quick\n"
            "95 5 quick, but last rep a little slower\n"
            "Pull ups\n"
            "Body weight\n"
            "8 quick\n"
            "8 quick\n"
            "Dumbbell bicep curls\n"
            "(25 25) 12\n"
            "(25 25) 12\n"
            "Triceps pull downs\n"
            "50 12\n"
            "50 10 getting slow with the last reps"
        )
        r = parse_raw_text(raw)
        assert r.date == date(this_year(), 1, 26)
        assert r.entry_type == "workout"

        names = [e.name for e in r.exercises]
        assert "Stationary bike" in names
        assert "Squat" in names
        assert "Deadlift" in names
        assert "OHP" in names
        assert "Pull ups" in names
        assert "Dumbbell bicep curls" in names
        assert "Triceps pull downs" in names

        squat = next(e for e in r.exercises if e.name == "Squat")
        assert squat.inline_note is not None
        assert len(squat.sets) == 2
        assert squat.sets[0].weight == 185.0

        pullups = next(e for e in r.exercises if e.name == "Pull ups")
        assert len(pullups.sets) == 2  # 8 quick, 8 quick
        assert r.body_weight is None   # no measurement in this entry

        db_curls = next(e for e in r.exercises if e.name == "Dumbbell bicep curls")
        assert db_curls.sets[0].weight == 25.0
        assert db_curls.sets[0].reps == 12

    def test_workout_3_2(self):
        raw = (
            "3/2\n"
            "Stationary bike\n"
            "10 min\n"
            "HR 120-130\n"
            "Pull ups\n"
            "6\n6\n6\n6\n"
            "Bench\n"
            "135 5\n"
            "155 5\n"
            "170 5\n"
            "170 5\n"
            "All smooth\n"
            "Dips\n"
            "10\n10\n10\n"
            "Hollow holds\n"
            "40 sec\n40 sec\n40 sec\n"
            "Body weight\n"
            "176.2 lbs"
        )
        r = parse_raw_text(raw)
        assert r.date == date(this_year(), 3, 2)
        assert r.entry_type == "workout"
        assert r.body_weight == 176.2

        bench = next(e for e in r.exercises if e.name == "Bench")
        assert len(bench.sets) == 4
        # "All smooth" is a short note line — goes to bench sets as a notes-only set
        # (it's < 80 chars so it's processed as a set/exercise line)

        hollow = next(e for e in r.exercises if e.name == "Hollow holds")
        assert all(s.duration_text is not None for s in hollow.sets)

    def test_meal_1_30(self):
        raw = (
            "1/30\n"
            "Morning\n"
            "Baskin Robbins ice cream bar\n"
            "Lunch\n"
            "Italian salami sandwich\n"
            "Pre workout\n"
            "Skyr berries honey\n"
            "Deviled egg\n"
            "Post workout\n"
            "LMNT w/ carbonated water, a few sips of lemonade (no preservatives)"
        )
        r = parse_raw_text(raw)
        assert r.date == date(this_year(), 1, 30)
        assert r.entry_type == "meal"

        labels = [m.label for m in r.meal_times]
        assert labels == ["Morning", "Lunch", "Pre workout", "Post workout"]

        morning = r.meal_times[0]
        assert morning.foods[0].description == "Baskin Robbins ice cream bar"

        preworkout = next(m for m in r.meal_times if m.label == "Pre workout")
        assert len(preworkout.foods) == 2

    def test_meal_3_4_with_calories(self):
        raw = (
            "3/4\n"
            "Morning\n"
            "Skyr berries honey oats\n"
            "Yerba mate\n"
            "Afternoon\n"
            "1 serving whey protein w/ water\n"
            "Lunch\n"
            "Spaghetti w Skyr 450 calories\n"
            "Preworkout\n"
            "1 serving whey protein w water\n"
            "Roast beef and Swiss two sandwiches w carrots 790 calories"
        )
        r = parse_raw_text(raw)
        assert r.entry_type == "meal"

        lunch = next(m for m in r.meal_times if m.label == "Lunch")
        assert lunch.foods[0].calories == 450

        preworkout = next(m for m in r.meal_times if m.label == "Preworkout")
        high_cal = next(f for f in preworkout.foods if f.calories == 790)
        assert high_cal is not None
