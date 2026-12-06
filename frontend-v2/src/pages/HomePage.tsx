import { Link } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import { assetUrl } from '../lib/config';

export default function HomePage() {
  return (
    <MainLayout description="Ian Randman's personal website.">
      <article className="post" id="index">
        <img
          className="home-image"
          src={assetUrl('/images/fireworks.jpg')}
          alt="bicycle with fireworks"
        />
        <p>
          Welcome to my website. I use this space to document my life adventures, like{' '}
          <Link to="/rides/florida-to-alaska/blog">riding my bicycle from Florida to Alaska</Link>.
          Please feel free to check out my <Link to="/rides">other trips</Link>, or you can check
          out my <Link to="/resume">resume</Link> or <Link to="/contact">contact</Link> me. You can
          also read more <Link to="/about">about me</Link>.
          <br />
          <br />I have also compiled news articles about myself on my{' '}
          <Link to="/press">Press page</Link>.
        </p>
      </article>
    </MainLayout>
  );
}
