/** Mission entries a new aircraft starts from, as the Takeoff weight sheet stores them. */
export const MISSION_START = {
  altitude: "10000",
  pax: "4",
  payloadLb: "0",
  range: "1200",
  crew: "2",
};

export type MissionStartField = keyof typeof MISSION_START;

export const missionKey = (field: string) => `kenya-one:mtow:${field}`;

export const OBSTACLE_HEIGHTS_FT = [50, 35] as const;

/**
 * Screen height at the end of the takeoff distance: 35 ft for commercial
 * aircraft, 50 ft for general aviation and military. Gudmundsson §17.3.6.
 */
export const obstacleHeightFor = (aircraftType: string) =>
  aircraftType === "Jet_Transport" ? 35 : 50;
