import { Link } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import ContactIcons from '../components/ContactIcons';

export default function ContactPage() {
  return (
    <MainLayout
      title="Contact"
      description="Contact Ian Randman via email @ ianrandman@gmail.com"
    >
      <article className="post" id="contact">
        <header>
          <div className="title">
            <h2 data-testid="heading">
              <Link to="/contact">Contact</Link>
            </h2>
          </div>
        </header>
        <div className="email-at">
          <p>Feel free to get in touch. You can email me at: </p>
          <a href="mailto:ianrandman@gmail.com">ianrandman@gmail.com</a>
        </div>
        <ContactIcons />
      </article>
    </MainLayout>
  );
}
