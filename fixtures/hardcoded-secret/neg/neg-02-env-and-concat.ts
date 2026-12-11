export const key = process.env.AWS_ACCESS_KEY_ID ?? '';
export const token = 'ghp_' + readFromVault();
export const path = `https://api.example.com/v1/${userId}/items`;
export const header = ['Authorization', `Bearer ${session.token}`].join(' ');
export const fallback = null;
