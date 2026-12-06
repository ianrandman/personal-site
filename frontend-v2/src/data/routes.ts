export interface NavRoute {
  index?: boolean;
  label: string;
  path: string;
}

export const navRoutes: NavRoute[] = [
  { index: true, label: 'Ian Randman', path: '/' },
  { label: 'About', path: '/about' },
  { label: 'Rides', path: '/rides' },
  { label: 'Resume', path: '/resume' },
  { label: 'Press', path: '/press' },
  { label: 'Contact', path: '/contact' },
  { label: 'Fundraiser', path: '/fundraiser' },
];
