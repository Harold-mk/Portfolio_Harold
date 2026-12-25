package dev.harold.portfolio.admin;

/** Une saisie refusée. La réponse 422 en donne la raison. */
class ProblemException extends RuntimeException {

    private final transient Problem problem;

    ProblemException(Problem problem) {
        super(problem.problem(), null, false, false);
        this.problem = problem;
    }

    Problem problem() {
        return problem;
    }
}
