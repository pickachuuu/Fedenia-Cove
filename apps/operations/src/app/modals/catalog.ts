export const groups = [
  { title: 'Reservations', examples: [
    ['new', 'New reservation', 790],
    ['edit', 'Edit reservation', 790],
    ['history', 'Activity history', 630],
  ] },
  { title: 'Payments and stays', examples: [
    ['deposit', 'Record deposit', 540],
    ['payment', 'Record payment', 540],
    ['check-in', 'Check in guest', 320],
    ['check-out', 'Check out with balance', 470],
    ['paid', 'Check out fully paid', 320],
    ['unsettled', 'Check out without payment access', 400],
    ['cancel', 'Cancel reservation', 340],
    ['no-show', 'Mark as no-show', 340],
    ['undo-check-in', 'Undo check-in', 340],
  ] },
  { title: 'Spaces', examples: [
    ['add-space', 'Add space', 780],
    ['edit-space', 'Edit space', 780],
    ['block', 'Block units', 660],
    ['reopen', 'Reopen rooms', 420],
    ['cancel-block', 'Cancel block', 420],
    ['add-category', 'Add category', 420],
    ['rename-category', 'Rename category', 420],
  ] },
  { title: 'Team and account', examples: [
    ['send', 'Send invitation', 320],
    ['resend', 'Resend invitation', 320],
    ['revoke', 'Revoke invitation', 320],
    ['sign-out', 'Sign out', 300],
  ] },
  { title: 'Guests', examples: [
    ['edit-guest', 'Edit guest', 520],
  ] },
] as const;

export type Example = typeof groups[number]['examples'][number];
export const examples = groups.flatMap<Example>(group => group.examples);
