import './SettingsPanel.css';

export default function SettingsPanel({ user, onSignOut }) {
  return (
    <div className="settings-panel">
      <div className="settings-section">
        <p className="settings-email">{user.email}</p>
        <button className="settings-signout-btn" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </div>
  );
}
