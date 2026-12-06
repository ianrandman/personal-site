import { Link } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import { BACKEND_API_BASE_URL } from '../lib/config';

export default function ResumePage() {
  const resumeUrl = `${BACKEND_API_BASE_URL}/static/ian_randman_resume.pdf`;

  return (
    <MainLayout title="Resume">
      <article className="post" id="resume">
        <header>
          <div className="title">
            <h2 data-testid="heading">
              <Link to="/resume">Resume</Link>
            </h2>
          </div>
        </header>
        <div className="w-full mb-4">
          <iframe
            src={resumeUrl}
            title="Ian Randman Resume"
            className="w-full border border-black/15"
            style={{ height: '80vh', minHeight: 600 }}
          />
        </div>
        <p>
          <a href={resumeUrl} className="button" download="ian_randman_resume.pdf">
            Download
          </a>
        </p>
      </article>
    </MainLayout>
  );
}
