import { useEffect, useRef } from 'react';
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
  const featureRefs = useRef([]);

  useEffect(() => {
    if (!window.matchMedia('(max-width: 768px)').matches) return;

    const mountTime = Date.now();

    const observers = featureRefs.current.map((el, i) => {
      if (!el) return null;
      const obs = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            // If the element was already in view on mount (< 200ms since mount),
            // wait for the hero animation to finish before revealing features.
            // If it came into view via scrolling, use the normal short stagger.
            const elapsed = Date.now() - mountTime;
            const alreadyInView = elapsed < 200;
            const baseDelay = alreadyInView ? Math.max(0, 550 - elapsed) : 0;
            setTimeout(() => el.classList.add('is-visible'), baseDelay + i * 120);
            obs.unobserve(el);
          }
        },
        { threshold: 0.2 }
      );
      obs.observe(el);
      return obs;
    });

    return () => observers.forEach((obs) => obs?.disconnect());
  }, []);

  return (
    <div className="landing">
      <div className="landing-hero">
        <p className="landing-wordmark">
          {'macros'.split('').map((char, i, arr) => (
            <span
              key={i}
              className={`landing-wordmark-char${i === arr.length - 1 ? ' landing-wordmark-char--last' : ''}`}
              style={{ '--char-delay': `${0.1 + i * 0.1}s` }}
            >
              {char}
            </span>
          ))}
        </p>
        <h1 className="landing-headline">
          Track your nutrition and training, plain and simple.
        </h1>
        <p className="landing-subtext">
          A notebook-style logger that understands your data — no rigid templates,
          just write naturally and let the app do the rest.
        </p>
        <div className="landing-features">
          {FEATURES.map((f, i) => (
            <div
              key={f.title}
              className="landing-feature"
              style={{ '--i': i }}
              ref={(el) => (featureRefs.current[i] = el)}
            >
              <span className="landing-feature-title">{f.title}</span>
              <span className="landing-feature-desc">{f.desc}</span>
            </div>
          ))}
        </div>

        <p className="landing-copyright landing-copyright--hero">
          © Macros App by undergroundstudios.io 2026
        </p>
      </div>

      <div className="landing-auth">
        <AuthPage embedded />
      </div>

      <p className="landing-copyright landing-copyright--mobile">
        © Macros App by undergroundstudios.io 2026
      </p>
    </div>
  );
}
