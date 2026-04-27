import './LegalPage.css';

export default function PrivacyPage() {
  return (
    <div className="legal-page">
      <div className="legal-container">
        <a className="legal-back" href="/">← Back to app</a>
        <h1 className="legal-title">Privacy Policy</h1>
        <p className="legal-meta"><strong>Effective Date:</strong> April 12, 2026</p>

        <p>This Privacy Policy explains how Macros App by Underground Studios collects, uses, and protects your data.</p>

        <h2>1. Your Rights</h2>
        <p>Depending on your location, you may have rights under:</p>
        <ul>
          <li>California Consumer Privacy Act</li>
          <li>General Data Protection Regulation</li>
        </ul>
        <p>These include access, correction, deletion, and data export.</p>
        <p>Contact: <a href="mailto:legal@undergroundstudios.io">legal@undergroundstudios.io</a></p>

        <h2>2. Information We Collect</h2>

        <h3>Account Data</h3>
        <ul>
          <li>Email</li>
          <li>Authentication data</li>
        </ul>

        <h3>User Content</h3>
        <ul>
          <li>Workout entries</li>
          <li>Nutrition and meal data</li>
          <li>Notes and free-text inputs</li>
          <li>Body and health-related metrics</li>
        </ul>

        <h3>AI Interaction Data</h3>
        <ul>
          <li>Chat messages</li>
          <li>AI prompts and responses</li>
        </ul>

        <h3>Technical Data</h3>
        <ul>
          <li>IP address</li>
          <li>Device/browser information</li>
          <li>Usage activity</li>
        </ul>

        <h2>3. How We Use Data</h2>
        <p>We use data to:</p>
        <ul>
          <li>Provide core functionality</li>
          <li>Store and process user entries</li>
          <li>Generate AI insights</li>
          <li>Improve system performance</li>
          <li>Ensure security and prevent abuse</li>
        </ul>

        <h2>4. AI Processing and Data Flow</h2>
        <p>When you use AI features:</p>
        <ul>
          <li>Your inputs may be sent to third-party AI providers (e.g., OpenAI, Anthropic)</li>
          <li>AI systems may access your stored data to generate responses</li>
          <li>Processing may occur outside your local jurisdiction</li>
        </ul>
        <p>We do not use your personal data to train AI models unless explicitly stated.</p>

        <h2>5. Data Storage &amp; Architecture</h2>
        <p>Your data is stored in secure infrastructure, including:</p>
        <ul>
          <li>Managed databases with row-level access controls</li>
          <li>Encrypted storage for sensitive credentials</li>
          <li>Authenticated access using secure tokens</li>
        </ul>
        <p>Access to data is restricted to your account context.</p>

        <h2>6. Data Sharing</h2>
        <p>We do not sell your personal data.</p>
        <p>We may share data with:</p>
        <ul>
          <li>Cloud infrastructure providers</li>
          <li>AI service providers</li>
          <li>Analytics tools</li>
          <li>Legal authorities if required</li>
        </ul>

        <h2>7. Data Security</h2>
        <p>We implement safeguards including:</p>
        <ul>
          <li>Encryption of sensitive data</li>
          <li>Access control mechanisms</li>
          <li>Rate limiting and abuse prevention systems</li>
        </ul>
        <p>However, no system is completely secure.</p>

        <h2>8. Data Retention</h2>
        <p>We retain data:</p>
        <ul>
          <li>While your account is active</li>
          <li>As needed for operational and legal purposes</li>
        </ul>
        <p>Deleted data may persist temporarily in backups.</p>

        <h2>9. Children's Privacy</h2>
        <p>The Service is not intended for users under 18.</p>

        <h2>10. International Users</h2>
        <p>Your data may be processed in countries outside your own.</p>

        <h2>11. Changes to Policy</h2>
        <p>We may update this policy periodically.</p>

        <h2>12. Severability</h2>
        <p>If any provision of this Privacy Policy is found to be unenforceable or invalid under applicable law, that provision will be limited or eliminated to the minimum extent necessary so that the remainder of this Privacy Policy continues in full force and effect.</p>

        <h2>13. Contact</h2>
        <p><a href="mailto:legal@undergroundstudios.io">legal@undergroundstudios.io</a></p>
      </div>
    </div>
  );
}
