import React, { useState, useEffect } from 'react';
import '../styles/AboutModal.css';
// Same artwork as the app/Dock icon (build/icon.* are generated from it).
import appIcon from '../../../../resources/icon.png';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface Versions {
  electron?: string;
  chrome?: string;
  node?: string;
  app?: string;
}

export function AboutModal({ isOpen, onClose }: AboutModalProps): React.ReactElement | null {
  const [versions, setVersions] = useState<Versions>({});
  const [showLicenses, setShowLicenses] = useState(false);
  // undefined = not loaded yet; null = not available (dev builds)
  const [notices, setNotices] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (!isOpen) return;

    // Fetch versions from the main process
    const loadVersions = async (): Promise<void> => {
      try {
        const v = await window.phosphor.getVersions?.();
        if (v) {
          setVersions(v);
        }
      } catch (error) {
        console.error('Failed to get versions:', error);
      }
    };

    loadVersions();
  }, [isOpen]);

  useEffect(() => {
    if (!showLicenses || notices !== undefined) return;
    window.phosphor
      .getThirdPartyNotices()
      .then((text) => setNotices(text))
      .catch((error) => {
        console.error('Failed to load third-party notices:', error);
        setNotices(null);
      });
  }, [showLicenses, notices]);

  if (!isOpen) return null;

  // Reopening the dialog should start on the About view, not the licenses.
  const handleClose = (): void => {
    setShowLicenses(false);
    onClose();
  };

  const handleBackdropClick = (e: React.MouseEvent): void => {
    if (e.target === e.currentTarget) {
      handleClose();
    }
  };

  const appVersion = versions.app;
  const appName = 'Phosphor Notes';
  const appUrl = 'https://github.com/adcaudill/phosphor-notes';

  return (
    <div className="modal-overlay" onClick={handleBackdropClick}>
      <div
        className={`modal-content about-modal${showLicenses ? ' about-modal--licenses' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="about-header">
          {showLicenses && (
            <button
              className="about-back"
              onClick={() => setShowLicenses(false)}
              type="button"
              aria-label="Back to About"
            >
              ← Back
            </button>
          )}
          <button className="about-close" onClick={handleClose} type="button" aria-label="Close">
            ✕
          </button>
        </div>

        {showLicenses ? (
          <div className="about-licenses">
            <h3 className="about-section-title">Third-Party Licenses</h3>
            {notices === undefined && <p className="about-licenses-status">Loading…</p>}
            {notices === null && (
              <p className="about-licenses-status">
                License notices are generated when the app is built for distribution, and
                aren&apos;t available in development builds.
              </p>
            )}
            {typeof notices === 'string' && <pre className="about-licenses-text">{notices}</pre>}
          </div>
        ) : (
          <div className="about-content">
            {/* Logo/Icon Area */}
            <div className="about-icon-area">
              <div className="about-app-icon">
                <img src={appIcon} alt="" width={96} height={96} draggable={false} />
              </div>
            </div>

            {/* App Name and Description */}
            <h1 className="about-title">{appName}</h1>
            {appVersion && <p className="about-version">Version {appVersion}</p>}
            <p className="about-description">
              A minimal, secure, and focused knowledge studio for the modern thinker.
            </p>

            {/* Links */}
            <div className="about-links">
              <a href={appUrl} className="about-link" target="_blank" rel="noopener noreferrer">
                GitHub Repository
                <span className="about-link-icon">↗</span>
              </a>
              <button type="button" className="about-link" onClick={() => setShowLicenses(true)}>
                Third-Party Licenses
              </button>
            </div>

            {/* Divider */}
            <div className="about-divider"></div>

            {/* Technical Details */}
            <div className="about-section">
              <h3 className="about-section-title">Technical Details</h3>
              <div className="about-versions">
                {versions.electron && (
                  <div className="version-item">
                    <span className="version-label">Electron</span>
                    <span className="version-value">v{versions.electron}</span>
                  </div>
                )}
                {versions.chrome && (
                  <div className="version-item">
                    <span className="version-label">Chromium</span>
                    <span className="version-value">v{versions.chrome}</span>
                  </div>
                )}
                {versions.node && (
                  <div className="version-item">
                    <span className="version-label">Node.js</span>
                    <span className="version-value">v{versions.node}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Copyright Footer */}
            <div className="about-footer">
              <p className="about-copyright">© 2026 Adam Caudill. See License for details.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
