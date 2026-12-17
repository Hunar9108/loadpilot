import { EventEmitter } from 'node:events';

export const CircuitState = {
  CLOSED: 'CLOSED',       // Normal operation
  OPEN: 'OPEN',           // Tripped; traffic blocked to allow recovery
  HALF_OPEN: 'HALF_OPEN'  // Trial mode: testing if backend has recovered
};

/**
 * CircuitBreaker protects backend nodes from cascading failure
 * and prevents hammering failing servers into complete crashes.
 */
export class CircuitBreaker extends EventEmitter {
  constructor(serverId, options = {}) {
    super();
    this.serverId = serverId;
    this.failureThreshold = options.failureThreshold || 3;
    this.cooldownPeriodMs = options.cooldownPeriodMs || 6000;
    this.halfOpenMaxRequests = options.halfOpenMaxRequests || 1;

    this.state = CircuitState.CLOSED;
    this.consecutiveFailures = 0;
    this.consecutiveSuccesses = 0;
    this.nextAttempt = Date.now();
    this.halfOpenRequestsCount = 0;
  }

  getState() {
    return this.state;
  }

  /**
   * Can this backend receive traffic right now?
   */
  canExecute() {
    const now = Date.now();

    if (this.state === CircuitState.OPEN) {
      if (now >= this.nextAttempt) {
        this.transitionTo(CircuitState.HALF_OPEN);
        this.halfOpenRequestsCount = 1;
        return true;
      }
      return false; // Fast-fail; preserve backend
    }

    if (this.state === CircuitState.HALF_OPEN) {
      if (this.halfOpenRequestsCount < this.halfOpenMaxRequests) {
        this.halfOpenRequestsCount++;
        return true;
      }
      return false;
    }

    return true; // CLOSED - allowed
  }

  /**
   * Record a successful response
   */
  recordSuccess() {
    this.consecutiveFailures = 0;

    if (this.state === CircuitState.HALF_OPEN) {
      this.consecutiveSuccesses++;
      if (this.consecutiveSuccesses >= this.halfOpenMaxRequests) {
        this.transitionTo(CircuitState.CLOSED);
      }
    }
  }

  /**
   * Record a failed response (5xx error, timeout, socket hangup)
   */
  recordFailure(error) {
    this.consecutiveFailures++;
    this.consecutiveSuccesses = 0;

    if (this.state === CircuitState.HALF_OPEN) {
      // Immediate trip back to OPEN if trial request fails
      this.transitionTo(CircuitState.OPEN);
      return;
    }

    if (this.consecutiveFailures >= this.failureThreshold) {
      this.transitionTo(CircuitState.OPEN);
    }
  }

  transitionTo(newState) {
    const oldState = this.state;
    this.state = newState;

    if (newState === CircuitState.OPEN) {
      this.nextAttempt = Date.now() + this.cooldownPeriodMs;
      this.consecutiveSuccesses = 0;
    } else if (newState === CircuitState.CLOSED) {
      this.consecutiveFailures = 0;
      this.consecutiveSuccesses = 0;
    } else if (newState === CircuitState.HALF_OPEN) {
      this.halfOpenRequestsCount = 0;
    }

    this.emit('stateChange', {
      serverId: this.serverId,
      from: oldState,
      to: newState,
      timestamp: Date.now()
    });
  }

  reset() {
    this.transitionTo(CircuitState.CLOSED);
    this.consecutiveFailures = 0;
    this.consecutiveSuccesses = 0;
  }
}
