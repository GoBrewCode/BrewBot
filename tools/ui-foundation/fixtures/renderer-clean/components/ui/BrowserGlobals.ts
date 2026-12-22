// window.brewbot belongs in the application adapter.
export const documentation = "window.brewbot";
export const viewport = () => window.innerWidth;
export const platformAction = (props: { openbot: () => void }) => props.openbot();
