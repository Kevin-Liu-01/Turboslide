/** The two commands, with the URL and the token flag filled in. */
export function connectCommands(
  url: string,
  deckId: string,
  tokenRequired: boolean,
): { push: string; pull: string } {
  const token = tokenRequired ? ' --token <TURBOSLIDE_TOKEN>' : '';
  return {
    push: `turboslide deck push ${deckId} --to ${url}${token}`,
    pull: `turboslide deck pull ${deckId} --from ${url}${token}`,
  };
}
