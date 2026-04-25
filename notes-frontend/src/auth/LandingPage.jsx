import AuthPage from './AuthPage.jsx';
import './LandingPage.css';

const FEATURES = [
  {
    title: 'Log freely',
    desc: 'Write meals and workouts as plain text — no forms, no dropdowns.',
  },
  {
    title: 'Parsed automatically',
    desc: 'Calories, macros, sets, and reps are extracted in the background as you type.',
  },
  {
    title: 'Ask your data',
    desc: 'An AI assistant answers questions about your history, trends, and progress.',
  },
];

export default function LandingPage() {
  return (
    <div className="landing">
      <div className="landing-hero">
        <p className="landing-wordmark">macros</p>
        <h1 className="landing-headline">
          Track your nutrition and training, plain and simple.
        </h1>
        <p className="landing-subtext">
          A notebook-style logger that understands your data — no rigid templates,
          just write naturally and let the app do the rest.
        </p>
        <div className="landing-features">
          {FEATURES.map((f, i) => (
            <div key={f.title} className="landing-feature" style={{ '--i': i }}>
              <span className="landing-feature-title">{f.title}</span>
              <span className="landing-feature-desc">{f.desc}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="landing-auth">
        <AuthPage embedded />
      </div>
    </div>
  );
}
