import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <>
      <title>404 Not Found</title>
      <meta name="description" content="The content you are looking for cannot be found." />
      <meta name="robots" content="noindex" />
      <div className="not-found p-8 text-center">
        <h1 data-testid="heading">Page Not Found</h1>
        <p>
          Return <Link to="/">home</Link>.
        </p>
      </div>
    </>
  );
}
