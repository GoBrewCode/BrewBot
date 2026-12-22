/** The page and its rail button show only on this computer's server, for an admin, with the switch on. */
export function slpcBoardAvailable(local: boolean, canAdminister: boolean, enabled: boolean | undefined): boolean {
  return local && canAdminister && enabled === true;
}
