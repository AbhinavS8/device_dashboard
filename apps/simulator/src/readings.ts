// Moves a little from the last value, and is pulled gently back towards the normal one.
export function nextValue(current: number, normal: number, step: number) {
  const change = (Math.random() - 0.5) * step;
  const pull = (normal - current) * 0.05;
  return current + change + pull;
}
