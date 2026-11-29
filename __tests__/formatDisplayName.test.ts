import {
  formatDisplayName,
  formatUserDisplayName,
} from '../Utils/formatDisplayName';

describe('display-name formatting', () => {
  it('capitalizes preferred names', () => {
    expect(formatDisplayName('b')).toBe('B');
    expect(formatDisplayName('betty')).toBe('Betty');
  });

  it('normalizes whitespace and capitalizes full names', () => {
    expect(formatDisplayName('  betty   james ')).toBe('Betty James');
    expect(formatUserDisplayName('betty', 'james')).toBe('Betty James');
  });

  it('handles missing names safely', () => {
    expect(formatDisplayName()).toBe('');
    expect(formatUserDisplayName(null, undefined)).toBe('');
  });
});
