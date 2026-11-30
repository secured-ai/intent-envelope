/**
 * Declared intent envelopes for AI agents.
 *
 * Two halves. `validate` answers whether an envelope is well formed. `evaluate` and
 * `EnforcementPoint` answer the question that matters at runtime: given this envelope,
 * may this call happen, and on whose authority was that decided.
 *
 * Zero runtime dependencies, deliberately. It runs the same conformance cases as the
 * Python implementation, from the same JSON files.
 *
 * Specification: https://securedai.org/agent-intent
 */

export {
  evaluate,
  defaultDataMatcher,
  defaultConditionMatcher,
  hostMatches,
  UnsupportedCondition,
  type CredentialFacts,
  type Call,
  type ConditionMatcher,
  type DataMatcher,
  type Decision,
  type DecisionRecord,
  type Envelope,
  type EscalateRule,
  type EvaluateOptions,
  type Limits,
  type Result,
  type RunState,
  type ToolGrant,
  type ResourceFacts,
  type TaskResource,
} from './evaluate.ts';

export {
  createSaasGateway,
  establishResource,
  SAAS_SYSTEMS,
  MAX_DEPTH,
  type GatewayOptions,
  type GatewayResponse,
  type Reader,
  type SaasRequest,
  type SaasSystem,
  type SystemConnection,
  type TaskOpen,
} from './saas.ts';

export {
  EnforcementPoint,
  Escalated,
  Refused,
  defaultFacts,
  type CheckOverrides,
  type EnforcementOptions,
  type FactsExtractor,
  type ToolFacts,
} from './enforce.ts';

export {
  admitComponent,
  canonical,
  checkAmendment,
  signAmendment,
  widening,
  type Admission,
  type AmendmentCheck,
  type AmendmentRecord,
  type ComponentManifest,
} from './amend.ts';

export {
  SCHEMA,
  SCHEMA_02,
  UnsupportedKeyword,
  ValidationError,
  assertKeywordsSupported,
  isDateTime,
  problems,
  validate,
  type Problem,
} from './validate.ts';

export {
  draftEnvelope,
  detectDrift,
  renderDrift,
  type DraftOptions,
  type DraftReport,
  type DriftItem,
  type DriftReport,
  type ObservedRecord,
} from './draft.ts';

export const VERSION = '0.2.0';
