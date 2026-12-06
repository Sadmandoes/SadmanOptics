// Sensor formats. Width and height in millimetres.
// Keys match the sensor strings used by ./gear.ts.

export type Sensor = { id: string; label: string; w: number; h: number };

export const SENSORS: Sensor[] = [
  { id: "6x7 (Medium Format)", label: "6×7 film", w: 70, h: 56 },
  { id: "6x6 (Medium Format)", label: "6×6 film", w: 56, h: 56 },
  { id: "Medium Format 44x33", label: "Medium format digital (44×33)", w: 43.8, h: 32.9 },
  { id: "35mm (full frame)", label: "Full frame (36×24)", w: 36, h: 24 },
  { id: "APS-C", label: "APS-C (23.5×15.6)", w: 23.5, h: 15.6 },
  { id: "APS-C (Canon)", label: "APS-C Canon (22.3×14.9)", w: 22.3, h: 14.9 },
  { id: "Micro Four Thirds", label: "Micro Four Thirds (17.3×13)", w: 17.3, h: 13 },
  { id: "1-inch", label: '1" (13.2×8.8)', w: 13.2, h: 8.8 },
  { id: "1/1.1-inch", label: '1/1.1" (11.6×8.7)', w: 11.6, h: 8.7 },
  { id: "1/1.3-inch", label: '1/1.3" (9.6×7.2)', w: 9.6, h: 7.2 },
  { id: "1/1.5-inch", label: '1/1.5" (8.5×6.4)', w: 8.5, h: 6.4 },
  { id: "1/2-inch", label: '1/2" (6.4×4.8)', w: 6.4, h: 4.8 },
  { id: "Smartphone", label: "Phone main camera (5.6×4.2)", w: 5.6, h: 4.2 },
  { id: "Webcam", label: "Webcam (3.6×2.7)", w: 3.6, h: 2.7 },
];

export const FULL_FRAME_DIAGONAL = Math.hypot(36, 24); // 43.27 mm

export function sensorById(id: string): Sensor {
  return SENSORS.find((s) => s.id === id) ?? SENSORS[3];
}
