import { selectTopCandidates } from './matching-policy';

type AdaptiveCandidate = {
    id: string;
    score: number;
    matchMethod: string;
    strengthComparison: string;
};

export const ADAPTIVE_POLICY_VERSION =
    'ADAPTIVE_V549';

export function adaptiveFallback<
    T extends AdaptiveCandidate
>(input: readonly T[]) {

    const valid = input.filter(candidate =>
        Number.isFinite(candidate.score) &&
        candidate.score >= 0 &&
        candidate.score <= 1 &&
        candidate.strengthComparison !==
            'INCOMPATIBLE'
    );

    const exact = valid.filter(candidate =>
        candidate.matchMethod === 'EXACT_PREFIX' &&
        candidate.score === 1
    );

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

    // Fuzzy results are diagnostic only.
    // Never assert identity from similarity alone.
    const candidates = selectTopCandidates(exact);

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