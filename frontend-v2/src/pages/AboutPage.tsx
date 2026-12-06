import { Link } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import { aboutPhotos } from '../data/aboutPhotos';

export default function AboutPage() {
  return (
    <MainLayout title="About" description="Learn about Ian Randman">
      <article className="post markdown" id="about">
        <header>
          <div className="title">
            <h2 data-testid="heading">
              <Link to="/about">About Me</Link>
            </h2>
          </div>
        </header>
        <p>
          Always having an interest in computing and with a catalyst from my cousin, I began to take
          computer engineering courses online in high school. By the start of college, I decided to
          pursue an education in software, leading to a major in Software Engineering, with which I
          can maintain a more business-oriented career outlook, learning how to best integrate
          software with the lives of consumers. I eventually wanted the ability to make
          production-ready software while also being qualified to work in more novel areas, which
          lead to me completing my master&apos;s in Computer Science with a focus in intelligent
          systems.
        </p>
        <p>
          My skills include knowledge of the practical application of software, theoretical aspects
          of computing, as well as computer hardware. My software engineering projects have taught me
          many of the processes used to create software for consumer use. Through computer science
          classes and projects, I have learned some of the limits of computing, including artificial
          intelligence, and have gained experience using the tools necessary to bring any software
          project to life. Finally, my courses and projects in computer engineering have given me a
          deeper understanding and appreciation of modern computing.
        </p>
        <p>
          Outside of school, I have taken a great interest in the outdoors. Growing up, my father
          introduced me to scouting. At the end of high school, I finished a large community service
          project, earning me the rank of Eagle Scout. Cycling has always been a passion of mine
          from a young age. During my time in Boy Scouts, I started going on longer rides to
          complete the requirements for the cycling merit badge. I chose to combine my love of
          camping and cycling, leading to me taking overnight trips on the bike. Always wanting to
          push myself in the spirit of exploring the world, I decided to embark on my bike trip from
          Key West, FL to Prudhoe Bay, AK, among other trips. Beyond cycling, I like to hike (but
          that&apos;s often too slow for me) and go snowboarding (often too expensive).
        </p>
        <hr />
        <div className="title">
          <h3 data-testid="heading">Please enjoy some photos of my dog...</h3>
        </div>
        <div className="columns-2 sm:columns-3 gap-2 my-4">
          {aboutPhotos.map((photo) => (
            <img
              key={photo.src}
              src={photo.src}
              width={photo.width}
              height={photo.height}
              alt="Dog"
              loading="lazy"
              className="w-full h-auto mb-2 block rounded-xs"
            />
          ))}
        </div>
        <p>
          Feel free to <Link to="/contact">contact</Link> me for more photos.
        </p>
      </article>
    </MainLayout>
  );
}
