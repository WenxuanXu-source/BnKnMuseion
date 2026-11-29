export function normalizeIsbn(value) {
  return String(value ?? '').replace(/[^\dXx]/g, '').toUpperCase();
}

export function isValidIsbn(value) {
  const isbn = normalizeIsbn(value);
  if (isbn.length === 10) {
    if (!/^\d{9}[\dX]$/.test(isbn)) return false;
    const sum = [...isbn].reduce((total, char, index) => {
      const digit = char === 'X' ? 10 : Number(char);
      return total + digit * (10 - index);
    }, 0);
    return sum % 11 === 0;
  }
  if (isbn.length === 13) {
    if (!/^\d{13}$/.test(isbn)) return false;
    const sum = [...isbn].reduce((total, char, index) => {
      const digit = Number(char);
      return total + digit * (index % 2 === 0 ? 1 : 3);
    }, 0);
    return sum % 10 === 0;
  }
  return false;
}

export function isbn10To13(value) {
  const isbn = normalizeIsbn(value);
  if (!isValidIsbn(isbn) || isbn.length !== 10) return '';
  const base = `978${isbn.slice(0, 9)}`;
  const sum = [...base].reduce((total, char, index) => {
    return total + Number(char) * (index % 2 === 0 ? 1 : 3);
  }, 0);
  const check = (10 - (sum % 10)) % 10;
  return `${base}${check}`;
}

export function isbn13To10(value) {
  const isbn = normalizeIsbn(value);
  if (!isValidIsbn(isbn) || !/^978\d{10}$/.test(isbn)) return '';
  const base = isbn.slice(3, 12);
  const sum = [...base].reduce((total, char, index) => total + Number(char) * (10 - index), 0);
  const check = (11 - (sum % 11)) % 11;
  return `${base}${check === 10 ? 'X' : check}`;
}
