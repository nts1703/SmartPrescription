import { selectTopCandidates } from './matching-policy';

type AdaptiveCandidate = {
    id: string;
    score: number;
    matchMethod: string;
    strengthComparison: string;
};

export const ADAPTIVE_POLICY_VERSION =
    'ADAPTIVE_V550_1';

export function adaptiveFallback<
    T extends AdaptiveCandidate
>(input: readonly T[]) {

    // 1. Validate candidate data.
    const valid = input.filter(candidate =>
        typeof candidate.id === 'string' &&
        candidate.id.trim().length > 0 &&
        Number.isFinite(candidate.score) &&
        candidate.score >= 0 &&
        candidate.score <= 1 &&
        candidate.strengthComparison !== 'INCOMPATIBLE'
    );

    // 2. Preserve exact prefix candidates.
    const exactPrefix = valid.filter(candidate =>
        candidate.matchMethod === 'EXACT_PREFIX' &&
        candidate.score === 1
    );

    // 3. Preserve normalized exact candidates.
    const normalizedExact = valid.filter(candidate =>
        candidate.matchMethod === 'HYBRID_V541' &&
        candidate.score === 1
    );

    // 4. Calculate adaptive diagnostic threshold.
    const ranked = selectTopCandidates(valid);

    const bestScore = ranked[0]?.score ?? 0;

    const threshold = Math.max(
        0.75,
        bestScore - 0.05
    );

    const diagnosticCandidates =
        selectTopCandidates(
            valid.filter(candidate =>
                candidate.score + 1e-9 >= threshold
            )
        );

    // 5. Restore normalized exact suggestions.
    // Non-exact fuzzy results remain diagnostic
    // until the next validation phase.
    const candidates = selectTopCandidates([
        ...exactPrefix,
        ...normalizedExact
    ]);

    // 6. Never automatically confirm identity.
    return {
        policyVersion: ADAPTIVE_POLICY_VERSION,

        candidates,

        diagnosticCandidates,

        threshold,

        status: candidates.length === 0
            ? 'UNKNOWN'
            : candidates.length === 1
                ? 'SINGLE_CANDIDATE'
                : 'AMBIGUOUS',

        requiresReview: true as const,

        isConfirmed: false as const
    };
}