import { CareerState } from '../types/career';
import { getClubById } from './careerLogic';

export interface InvitableGuest {
  id: string;
  name: string;
  roleLabel: string;
  category: 'friend' | 'teammate' | 'coach';
  primaryColor: string;
  secondaryColor: string;
  jerseyNumber: number;
  skinTone: string;
  hairColor: string;
}

export function getInvitableGuests(career: CareerState): InvitableGuest[] {
  const club = getClubById(career.contract.clubId);
  const out: InvitableGuest[] = [];

  // 1. Friends from phone contacts
  const contacts = career.phoneState?.contacts ?? [];
  contacts.forEach((ct, idx) => {
    out.push({
      id: `friend_${ct.id}`,
      name: ct.name,
      roleLabel: ct.roleLabel || 'صديقك',
      category: 'friend',
      primaryColor: idx % 2 === 0 ? '#0ea5e9' : '#10b981',
      secondaryColor: '#f8fafc',
      jerseyNumber: 7 + idx,
      skinTone: '#d8a074',
      hairColor: '#1e1b18',
    });
  });

  // Always include 2 close friends if contacts list is empty
  if (contacts.length === 0) {
    out.push(
      {
        id: 'friend_khaled',
        name: 'خالد العتيبي',
        roleLabel: 'صديق مقرّب',
        category: 'friend',
        primaryColor: '#0ea5e9',
        secondaryColor: '#f8fafc',
        jerseyNumber: 10,
        skinTone: '#d8a074',
        hairColor: '#141414',
      },
      {
        id: 'friend_fahad',
        name: 'فهد الدوسري',
        roleLabel: 'صديق مقرّب',
        category: 'friend',
        primaryColor: '#10b981',
        secondaryColor: '#f8fafc',
        jerseyNumber: 8,
        skinTone: '#c6885c',
        hairColor: '#1e1b18',
      }
    );
  }

  // 2. Club Teammates
  const teammates = [
    { id: 'tm_1', name: `سالم (${club.shortName})`, num: 29, skin: '#d8a074' },
    { id: 'tm_2', name: `سلمان (${club.shortName})`, num: 7, skin: '#e0ab82' },
    { id: 'tm_3', name: `ناصر (${club.shortName})`, num: 9, skin: '#b97b4f' },
    { id: 'tm_4', name: `ياسر (${club.shortName})`, num: 12, skin: '#d8a074' },
  ];
  teammates.forEach((tm) => {
    out.push({
      id: tm.id,
      name: tm.name,
      roleLabel: `زميلك في ${club.shortName}`,
      category: 'teammate',
      primaryColor: club.primaryColor,
      secondaryColor: club.secondaryColor,
      jerseyNumber: tm.num,
      skinTone: tm.skin,
      hairColor: '#141414',
    });
  });

  // 3. Head Coach
  out.push({
    id: 'coach_main',
    name: `مدرب ${club.shortName}`,
    roleLabel: 'المدرب الفني',
    category: 'coach',
    primaryColor: '#1e293b',
    secondaryColor: '#facc15',
    jerseyNumber: 1,
    skinTone: '#e5b899',
    hairColor: '#475569',
  });

  return out;
}
