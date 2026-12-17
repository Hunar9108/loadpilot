
export class RoundRobinAlgorithm {
  constructor() {
    this.name = 'round-robin';
    this.currentIndex = 0;
  }

  select(backends, request) {
    if (!backends || backends.length === 0) {
      return null;
    }

    if (this.currentIndex >= backends.length) {
      this.currentIndex = 0;
    }


    const chosenServer = backends[this.currentIndex];

    this.currentIndex++;


    if (this.currentIndex >= backends.length) {
      this.currentIndex = 0;
    }

    return chosenServer;
  }
}
