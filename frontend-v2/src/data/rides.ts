import ridesData from './rides.json';

export interface Ride {
  codename: string;
  title: string;
  startDate: string;
  starred?: boolean;
  description: string;
}

export const rides: Ride[] = ridesData;
