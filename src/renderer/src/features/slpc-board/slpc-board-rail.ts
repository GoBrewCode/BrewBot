export function slpcBoardAvailable(local: boolean, canAdminister: boolean, enabled: boolean | undefined): boolean {
  return local && canAdminister && enabled === true;
}
