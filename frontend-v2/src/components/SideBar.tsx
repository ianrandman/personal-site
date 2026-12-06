import { Link } from 'react-router-dom';
import { assetUrl } from '../lib/config';
import ContactIcons from './ContactIcons';

export default function SideBar() {
  return (
    <section id="sidebar">
      <section id="intro">
        <Link to="/" className="logo">
          <img src={assetUrl('/images/me.jpg')} alt="Ian Randman" />
        </Link>
        <header>
          <h2>Ian Randman</h2>
          <p>
            <a href="mailto:ianrandman@gmail.com">ianrandman@gmail.com</a>
          </p>
        </header>
      </section>

      <section className="blurb">
        <h2>About</h2>
        <p>
          Hi, I&apos;m Ian. I am a recent graduate of Rochester Institute of Technology with degrees in
          Computer Science (M.S.) and Software Engineering (B.S.). I am interested in all things AI,
          computer vision, and autonomous vehicles.
        </p>
      </section>

      <section id="footer">
        <ContactIcons />
        <p className="copyright">
          &copy; Ian Randman <Link to="/">ianrandman.com</Link>.
        </p>
      </section>
    </section>
  );
}
