import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { navRoutes } from '../data/routes';

export default function Navigation() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const legacyUrl = `${location.pathname}${location.search}${location.hash}` || '/';

  return (
    <header id="header">
      <h1 className="index-link">
        {navRoutes
          .filter((l) => l.index)
          .map((l) => (
            <Link key={l.label} to={l.path}>
              {l.label}
            </Link>
          ))}
      </h1>

      <nav className="links">
        <ul>
          {navRoutes
            .filter((l) => !l.index)
            .map((l) => (
              <li key={l.label}>
                <Link to={l.path}>
                  {l.label === 'Fundraiser' ? (
                    <span style={{ color: '#FF0000' }}>{l.label}</span>
                  ) : (
                    l.label
                  )}
                </Link>
              </li>
            ))}
        </ul>
      </nav>

      <div className="main" style={{ display: 'flex', alignItems: 'center', gap: '0.5em' }}>
        {import.meta.env.DEV && (
          <a
            href={legacyUrl}
            title="Switch to legacy CRA frontend (v1)"
            style={{
              fontFamily: '"Raleway", Helvetica, sans-serif',
              fontSize: '0.65em',
              fontWeight: 800,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              padding: '0.3em 0.6em',
              border: '1px solid rgba(160,160,160,0.45)',
              borderRadius: '4px',
              lineHeight: 1.4,
              marginRight: '0.5em',
              backgroundColor: '#eef3ff',
              color: '#2e59ba',
              whiteSpace: 'nowrap',
            }}
          >
            <span className="hidden sm:inline">v2 → Switch to v1</span>
            <span className="sm:hidden">v1</span>
          </a>
        )}

        <button
          type="button"
          className="hamburger-toggle"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          onClick={() => setMenuOpen((prev) => !prev)}
          style={{
            background: 'transparent',
            border: 0,
            borderLeft: 'solid 1px rgba(160, 160, 160, 0.3)',
            padding: '0 0.85em',
            height: '100%',
            cursor: 'pointer',
            fontSize: '25px',
            lineHeight: 1,
            color: '#646464',
          }}
        >
          {menuOpen ? '✕' : '☰'}
        </button>
      </div>

      {menuOpen && (
        <>
          <div
            onClick={() => setMenuOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(0,0,0,0.35)',
              zIndex: 10001,
            }}
          />
          <aside
            style={{
              position: 'fixed',
              top: 0,
              right: 0,
              bottom: 0,
              width: '20em',
              maxWidth: '85vw',
              backgroundColor: '#ffffff',
              borderLeft: 'solid 1px rgba(160, 160, 160, 0.3)',
              padding: '2.5em 2em',
              zIndex: 10002,
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '1em' }}>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMenuOpen(false)}
                style={{
                  background: 'transparent',
                  border: 0,
                  fontSize: '22px',
                  cursor: 'pointer',
                  color: '#646464',
                }}
              >
                ✕
              </button>
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {navRoutes.map((l) => (
                <li
                  key={l.label}
                  style={{
                    borderTop: 'dotted 1px rgba(160, 160, 160, 0.3)',
                    padding: '1em 0',
                  }}
                >
                  <Link
                    className="hamburger-link"
                    to={l.path}
                    onClick={() => setMenuOpen(false)}
                    style={{ display: 'block', borderBottom: 0 }}
                  >
                    <h3 style={{ margin: 0, fontSize: l.index ? '0.9em' : '0.8em' }}>
                      {l.label === 'Fundraiser' ? (
                        <span style={{ color: '#FF0000' }}>{l.label}</span>
                      ) : (
                        l.label
                      )}
                    </h3>
                  </Link>
                </li>
              ))}
            </ul>
          </aside>
        </>
      )}
    </header>
  );
}
