import './LegalPage.css';

export default function TermsPage() {
  return (
    <div className="legal-page">
      <div className="legal-container">
        <a className="legal-back" href="/">← Back to app</a>
        <h1 className="legal-title">Terms of Service</h1>
        <p className="legal-meta"><strong>Effective Date:</strong> April 27, 2026</p>

        <p>Welcome to Macros App by Underground Studios ("Company," "we," "our," or "us"). These Terms govern your use of our services ("Service").</p>
        <p>By using the Service, you agree to these Terms.</p>

        <h2>1. Description of Service</h2>
        <p>The Service provides:</p>
        <ul>
          <li>Workout and nutrition tracking</li>
          <li>Data storage and analysis</li>
          <li>AI-powered insights and chat functionality</li>
          <li>Future social and community features</li>
        </ul>
        <p>Features may change at any time.</p>

        <h2>2. No Medical or Professional Advice</h2>
        <p>The Service does not provide medical, nutritional, or fitness advice.</p>
        <p>All outputs (including AI-generated content):</p>
        <ul>
          <li>Are informational only</li>
          <li>May be inaccurate or incomplete</li>
          <li>Should not be relied upon as medical guidance</li>
        </ul>
        <p>You agree to consult qualified professionals before making health decisions.</p>

        <h2>3. Assumption of Risk</h2>
        <p>You acknowledge that:</p>
        <ul>
          <li>Physical activity and dietary changes involve risk</li>
          <li>You voluntarily assume all risks of injury, illness, or harm</li>
        </ul>
        <p>You use the Service at your own risk.</p>

        <h2>4. User Accounts &amp; Security</h2>
        <p>You are responsible for:</p>
        <ul>
          <li>Maintaining account confidentiality</li>
          <li>All activity under your account</li>
        </ul>
        <p>We authenticate users using secure token-based systems. You agree not to attempt to bypass authentication or access other users' data.</p>

        <h2>5. User Data Ownership</h2>
        <p>You retain ownership of all data you submit.</p>
        <p>You grant us a limited license to store, process, analyze, and display your data solely to operate and improve the Service.</p>

        <h2>6. AI Features and Data Access</h2>
        <p>The Service includes AI-powered functionality.</p>
        <p>You acknowledge and agree that:</p>
        <ul>
          <li>AI systems may access your data (e.g., workouts, meals, notes) to generate responses</li>
          <li>AI outputs may be incorrect, incomplete, or misleading</li>
          <li>You are solely responsible for how you use AI-generated content</li>
        </ul>
        <p>AI systems operate under strict access controls and only access your data as authorized by your account.</p>

        <h2>7. Third-Party AI Providers</h2>
        <p>We may use third-party AI providers, including but not limited to OpenAI and Anthropic.</p>
        <p>By using AI features, you agree that:</p>
        <ul>
          <li>Your inputs may be transmitted to these providers for processing</li>
          <li>These providers process data according to their own policies</li>
          <li>We are not responsible for their actions or policies</li>
        </ul>

        <h2>8. Acceptable Use</h2>
        <p>You agree not to:</p>
        <ul>
          <li>Use the Service unlawfully</li>
          <li>Upload harmful, abusive, or misleading content</li>
          <li>Attempt to access other users' data</li>
          <li>Interfere with system integrity</li>
        </ul>
        <p>If social features are enabled, additional content moderation policies may apply.</p>

        <h2>9. Future Social Features</h2>
        <p>If social features are introduced:</p>
        <ul>
          <li>You retain ownership of your content</li>
          <li>You grant us a license to display and distribute your content within the Service</li>
          <li>You are responsible for content you share</li>
        </ul>
        <p>We reserve the right to remove content that violates policies.</p>

        <h2>10. Subscriptions &amp; Billing</h2>
        <p>Certain features may require payment.</p>
        <p>You agree:</p>
        <ul>
          <li>Pricing will be disclosed before purchase</li>
          <li>Subscriptions may auto-renew unless canceled</li>
          <li>Fees are non-refundable unless required by law</li>
        </ul>

        <h2>11. Data Deletion</h2>
        <p>You may request account and data deletion.</p>
        <p>Upon deletion:</p>
        <ul>
          <li>Your data will be removed from active systems</li>
          <li>Some data may persist temporarily in backups</li>
        </ul>

        <h2>12. Disclaimer of Warranties</h2>
        <p>The Service is provided "as is" without warranties of any kind.</p>

        <h2>13. Limitation of Liability</h2>
        <p>To the fullest extent permitted by law, we are not liable for:</p>
        <ul>
          <li>Health outcomes</li>
          <li>Injuries</li>
          <li>Data loss</li>
          <li>Indirect or consequential damages</li>
        </ul>

        <h2>14. Indemnification</h2>
        <p>You agree to indemnify the Company against claims arising from your use of the Service.</p>

        <h2>15. Changes to Terms</h2>
        <p>We may update these Terms at any time.</p>

        <h2>16. Governing Law</h2>
        <p>These Terms are governed by the laws of Arizona, United States.</p>

        <h2>17. Severability</h2>
        <p>If any provision of these Terms is found to be unenforceable or invalid under applicable law, that provision will be limited or eliminated to the minimum extent necessary so that these Terms shall otherwise remain in full force and effect.</p>

        <h2>18. Contact</h2>
        <p><a href="mailto:legal@undergroundstudios.io">legal@undergroundstudios.io</a></p>
      </div>
    </div>
  );
}
