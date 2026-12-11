import type { Station } from '#shared/types/station'

// Datos ilustrativos basados en estaciones Santander Cycles del centro de Londres
export const MOCK_STATIONS: Station[] = [
  { id: '1', name: 'River Street', lat: 51.5271, long: -0.1035, installed: true, locked: false, temporary: false, nbBikes: 7, nbStandardBikes: 5, nbEBikes: 2, nbEmptyDocks: 8, nbDocks: 15 },
  { id: '2', name: 'Clerkenwell Road', lat: 51.5245, long: -0.1090, installed: true, locked: false, temporary: false, nbBikes: 4, nbStandardBikes: 3, nbEBikes: 1, nbEmptyDocks: 12, nbDocks: 16 },
  { id: '3', name: 'Farringdon Lane', lat: 51.5222, long: -0.1044, installed: true, locked: false, temporary: false, nbBikes: 10, nbStandardBikes: 8, nbEBikes: 2, nbEmptyDocks: 4, nbDocks: 14 },
  { id: '4', name: 'Camden High Street', lat: 51.5390, long: -0.1426, installed: true, locked: false, temporary: false, nbBikes: 6, nbStandardBikes: 4, nbEBikes: 2, nbEmptyDocks: 9, nbDocks: 15 },
  { id: '5', name: 'Hyde Park Corner', lat: 51.5031, long: -0.1527, installed: true, locked: false, temporary: false, nbBikes: 9, nbStandardBikes: 7, nbEBikes: 2, nbEmptyDocks: 11, nbDocks: 20 },
  { id: '6', name: 'Covent Garden', lat: 51.5117, long: -0.1226, installed: true, locked: false, temporary: false, nbBikes: 5, nbStandardBikes: 5, nbEBikes: 0, nbEmptyDocks: 7, nbDocks: 12 },
  { id: '7', name: 'Waterloo Bridge', lat: 51.5054, long: -0.1121, installed: true, locked: false, temporary: false, nbBikes: 12, nbStandardBikes: 9, nbEBikes: 3, nbEmptyDocks: 6, nbDocks: 18 },
  { id: '8', name: 'Angel Islington', lat: 51.5322, long: -0.1058, installed: true, locked: false, temporary: false, nbBikes: 3, nbStandardBikes: 2, nbEBikes: 1, nbEmptyDocks: 13, nbDocks: 16 },
  { id: '9', name: 'Marylebone High Street', lat: 51.5225, long: -0.1492, installed: true, locked: false, temporary: false, nbBikes: 8, nbStandardBikes: 6, nbEBikes: 2, nbEmptyDocks: 8, nbDocks: 16 },
  { id: '10', name: 'Shoreditch High Street', lat: 51.5250, long: -0.0753, installed: true, locked: false, temporary: false, nbBikes: 6, nbStandardBikes: 4, nbEBikes: 2, nbEmptyDocks: 10, nbDocks: 16 },
  { id: '11', name: 'London Bridge', lat: 51.5055, long: -0.0877, installed: true, locked: false, temporary: false, nbBikes: 11, nbStandardBikes: 8, nbEBikes: 3, nbEmptyDocks: 5, nbDocks: 16 },
  { id: '12', name: 'Bloomsbury Square', lat: 51.5200, long: -0.1269, installed: true, locked: false, temporary: false, nbBikes: 4, nbStandardBikes: 3, nbEBikes: 1, nbEmptyDocks: 10, nbDocks: 14 },
  { id: '13', name: "King's Cross", lat: 51.5308, long: -0.1237, installed: true, locked: false, temporary: false, nbBikes: 14, nbStandardBikes: 10, nbEBikes: 4, nbEmptyDocks: 10, nbDocks: 24 },
  { id: '14', name: 'Westminster Pier', lat: 51.5010, long: -0.1270, installed: true, locked: false, temporary: false, nbBikes: 5, nbStandardBikes: 4, nbEBikes: 1, nbEmptyDocks: 9, nbDocks: 14 }
]
