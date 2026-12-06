export interface ContactItem {
  link: string;
  label: string;
  iconKey:
    | 'github'
    | 'linkedin'
    | 'facebook'
    | 'instagram'
    | 'snapchat'
    | 'twitter'
    | 'discord'
    | 'email'
    | 'strava';
}

export const contactData: ContactItem[] = [
  { link: 'https://github.com/ianrandman', label: 'Github', iconKey: 'github' },
  { link: 'https://www.linkedin.com/in/ianrandman', label: 'LinkedIn', iconKey: 'linkedin' },
  { link: 'https://www.facebook.com/ianrandman', label: 'Facebook', iconKey: 'facebook' },
  { link: 'https://www.instagram.com/ianrandman', label: 'Instagram', iconKey: 'instagram' },
  { link: 'https://www.snapchat.com/add/ianrandman', label: 'Snapchat', iconKey: 'snapchat' },
  { link: 'https://twitter.com/ianrandman', label: 'Twitter', iconKey: 'twitter' },
  { link: 'https://discordapp.com/users/402887848056979476', label: 'Discord', iconKey: 'discord' },
  { link: 'mailto:ianrandman@gmail.com', label: 'Email', iconKey: 'email' },
  { link: 'https://www.strava.com/athletes/ianrandman', label: 'Strava', iconKey: 'strava' },
];
