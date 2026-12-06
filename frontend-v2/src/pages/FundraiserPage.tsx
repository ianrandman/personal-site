import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';

const FUNDRAISER_URL =
  'https://web.archive.org/web/20230419104759/http://give.hackensackmeridianhealth.org/site/TR?px=2231940&fr_id=2030&pg=personal';

export default function FundraiserPage() {
  const redirect = () => {
    window.location.replace(FUNDRAISER_URL);
  };

  useEffect(() => {
    redirect();
  }, []);

  return (
    <MainLayout title="Fundraiser">
      <article className="post markdown" id="fundraiser">
        <header>
          <div className="title">
            <h2 data-testid="heading">
              <Link to="/fundraiser">Fundraiser</Link>
            </h2>
          </div>
        </header>
        <button type="button" className="legacy-btn" onClick={redirect}>
          Click here if you are not redirected
        </button>
      </article>
    </MainLayout>
  );
}
