// The Claude models someone can pick in Settings. Prices are in dollars per million tokens.
export const MODELS = [
  { id: 'claude-opus-5-6', name: 'Most accurate', price: 'About 2 to 4 cents a receipt', input: 4, output: 20, fallback: true },
  { id: 'claude-haiku-5-5', name: 'Cheapest', price: 'Under a cent a receipt', input: 0.1, output: 0.5, fallback: false },
];
