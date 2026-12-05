const params = new URLSearchParams(location.search);

/** Temporary AR feature switches from the URL for isolating frame-time costs on the device. */
export const PERF_FLAGS = {
  depth: !params.has('nodepth'),
  light: !params.has('nolight'),
  environment: !params.has('noenv'),
  antialias: !params.has('noaa'),
};
