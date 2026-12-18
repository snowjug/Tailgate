// Three significant digits with trailing zeros dropped: 4.5, 3, 0.625.
export const significant = (value: number) =>
  String(Number(value.toPrecision(3)));
