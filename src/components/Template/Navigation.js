import React from 'react';
import { Link, useLocation } from 'react-router-dom';

import Hamburger from './Hamburger';
import routes from '../../data/routes';

// Websites Navbar, displays routes defined in 'src/data/routes'
const Navigation = () => {
  const { pathname, search, hash } = useLocation();
  const v2Href = `/v2${pathname}${search}${hash}`;

  return (
    <header id="header">
      <h1 className="index-link">
        {routes.filter((l) => l.index).map((l) => (
          <Link key={l.label} to={l.path}>{l.label}</Link>
        ))}
      </h1>
      <nav className="links">
        <ul>
          {routes.filter((l) => !l.index).map((l) => {
            if (l.label !== 'Fundraiser') {
              return (
                <li key={l.label}>
                  <Link to={l.path}>{l.label}</Link>
                </li>
              );
            }
            return (
              <li key={l.label}>
                <Link to={l.path}><div style={{ color: '#FF0000' }}>{l.label}</div></Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {process.env.NODE_ENV === 'development' && (
        <a
          href={v2Href}
          title="Switch to new Vite + React 19 frontend (v2)"
          style={{
            fontFamily: '"Raleway", Helvetica, sans-serif',
            fontSize: '0.65em',
            fontWeight: 800,
            letterSpacing: '0.15em',
            textTransform: 'uppercase',
            padding: '0.35em 0.75em',
            border: '1px solid rgba(160,160,160,0.45)',
            borderRadius: '4px',
            lineHeight: 1.4,
            marginRight: '0.5em',
            alignSelf: 'center',
            backgroundColor: '#f6f6f6',
            color: '#3c3b3b',
            whiteSpace: 'nowrap',
          }}
        >
          v1 → Switch to v2
        </a>
      )}
      <Hamburger />
    </header>
  );
};

export default Navigation;
