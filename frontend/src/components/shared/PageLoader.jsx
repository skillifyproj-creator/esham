import { createPortal } from 'react-dom';
import { useLocation } from 'react-router';
import { usePreferences } from '../../context/PreferencesContext';
import { pageTitle } from '../../services/pageTitles';
import '../../styles/page-loader.css';

// Full-screen loading page: the site's beige background, the name of the page being
// loaded in burgundy, and a moving bar. `title` overrides the name taken from the URL.
export default function PageLoader({ title }) {
  const { language } = usePreferences();
  const { pathname } = useLocation();
  const ar = language === 'ar';
  const name = title || pageTitle(pathname, language);
  // Rendered into <body>: a parent with a CSS transform would otherwise shift a fixed overlay.
  const screen = (
    <div className="page-loader" role="status" aria-live="polite" dir={ar ? 'rtl' : 'ltr'}>
      <div className="page-loader__inner">
        <span className="page-loader__label">
          {ar ? 'جارٍ تحميل' : 'Loading'}
          <span className="page-loader__dots" aria-hidden="true"><i /><i /><i /></span>
        </span>
        <h1 className="page-loader__title">{name}</h1>
        <span className="page-loader__bar" aria-hidden="true" />
      </div>
    </div>
  );
  return typeof document === 'undefined' ? screen : createPortal(screen, document.body);
}
