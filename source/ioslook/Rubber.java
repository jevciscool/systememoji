package ioslook;

/** The iPhone's scroll physics: how far a list stretches, and how it springs back. */
final class Rubber {
    /** UIScrollView's own resistance. */
    private static final float RESISTANCE = 0.55f;
    /** A critically damped spring with stiffness 100, so lists settle without wobbling. */
    private static final float PACE = 10f;

    private Rubber() {}

    /** How far the list moves when a finger has pulled this far past the edge. */
    static float stretch(float pull, float size) {
        float far = Math.abs(pull);
        return Math.signum(pull) * (1f - 1f / (far * RESISTANCE / size + 1f)) * size;
    }

    /** The pull that stretches the list this far. */
    static float pull(float stretch, float size) {
        float far = Math.min(Math.abs(stretch), size * 0.95f);
        return Math.signum(stretch) * far * size / (RESISTANCE * (size - far));
    }

    /** Where the list is, this many seconds after it was let go at a place with a speed. */
    static float spring(float place, float speed, float seconds) {
        return (float) ((place + (speed + PACE * place) * seconds) * Math.exp(-PACE * seconds));
    }
}
