export interface Station {
  id: string
  name: string
  lat: number
  long: number
  installed: boolean
  locked: boolean
  temporary: boolean
  nbBikes: number
  nbStandardBikes: number
  nbEBikes: number
  nbEmptyDocks: number
  nbDocks: number
}
