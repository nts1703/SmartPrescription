
import { selectTopCandidates } from './matching-policy';

type IndependentEvidence = 'VERIFIED' | 'MISSING';

type AdaptiveCandidate = {
    id: string;
    score: number;
    matchMethod: string;
    strengthComparison: string;
    independentEvidence?: IndependentEvidence;
};

export const ADAPTIVE_POLICY_VERSION = 'ADAPTIVE_V550_4';

const MIN_SCORE = 0.75;
const SCORE_GAP = 0.05;
const EPSILON = 1e-9;

export function adaptiveFallback<T extends AdaptiveCandidate>(
    input: readonly T[]
) {
    // STEP 1: Validate candidate data
    const valid = input.filter(candidate =>
        typeof candidate.id === 'string' &&
        candidate.id.trim().length > 0 &&
        Number.isFinite(candidate.score) &&
        candidate.score >= 0 &&
        candidate.score <= 1 &&
        candidate.strengthComparison !== 'INCOMPATIBLE'
    );

    // STEP 2: Preserve exact matching
    const exactPrefix = valid.filter(candidate =>
        candidate.matchMethod === 'EXACT_PREFIX' &&
        candidate.score === 1
    );

    const normalizedExact = valid.filter(candidate =>
        candidate.matchMethod === 'HYBRID_V541' &&
        candidate.score === 1
    );

    const exactCandidates = selectTopCandidates([
        ...exactPrefix,
        ...normalizedExact
    ]);

    // STEP 3: Calculate diagnostic threshold
    const ranked = selectTopCandidates(valid);

    const bestScore = ranked[0]?.score ?? 0;

    const diagnosticThreshold = Math.max(
        MIN_SCORE,
        bestScore - SCORE_GAP
    );

    const diagnosticCandidates = selectTopCandidates(
        valid.filter(candidate =>
            candidate.score + EPSILON >= diagnosticThreshold
        )
    );

    // STEP 4: Experimental evidence gate
    // VERIFIED is currently used only in synthetic tests.
    // Do not infer VERIFIED from similarity or attributes.
    const eligibleFuzzy = valid.filter(candidate =>
        candidate.matchMethod === 'HYBRID_V541' &&
        candidate.score < 1 &&
        candidate.strengthComparison === 'COMPATIBLE' &&
        candidate.independentEvidence === 'VERIFIED'
    );

    // STEP 5: Independent fuzzy threshold
    const rankedFuzzy = selectTopCandidates(eligibleFuzzy);

    const bestFuzzyScore = rankedFuzzy[0]?.score ?? 0;

    const fuzzyThreshold = Math.max(
        MIN_SCORE,
        bestFuzzyScore - SCORE_GAP
    );

    const fuzzyCandidates = selectTopCandidates(
        eligibleFuzzy.filter(candidate =>
            candidate.score + EPSILON >= fuzzyThreshold
        )
    );

    // STEP 6: Exact candidates have priority
    const candidates = exactCandidates.length > 0
        ? exactCandidates
        : fuzzyCandidates;

    // STEP 7: Determine result status
    const status = candidates.length === 0
        ? 'UNKNOWN'
        : candidates.length === 1
            ? 'SINGLE_CANDIDATE'
            : 'AMBIGUOUS';

    return {
        policyVersion: ADAPTIVE_POLICY_VERSION,

        candidates,
        diagnosticCandidates,

        // Preserve backward compatibility
        threshold: diagnosticThreshold,

        diagnosticThreshold,
        fuzzyThreshold,

        status,

        // Mandatory human review
        requiresReview: true as const,
        isConfirmed: false as const
    };
}
