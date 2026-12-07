// Aturan bento iklan beranda: pola 2 + 1 kolom, lalu 3 kolom penuh, berulang.
// Sisa 1 kartu di akhir dibuat full width supaya grid tidak bolong.
export function computeIklanSpans(count) {
  const spans = [];
  let i = 0;
  while (i < count) {
    const remaining = count - i;
    if (remaining === 1) {
      spans.push(3);
      i += 1;
    } else if (remaining === 2) {
      spans.push(2, 1);
      i += 2;
    } else {
      spans.push(2, 1, 3);
      i += 3;
    }
  }
  return spans;
}
