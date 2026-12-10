package kr.framenote.camera;

import java.util.ArrayList;
import java.util.List;

/** Local limb zones in upright image coordinates. Preserve the shoulder, elbow, wrist, knee and ankle joints. */
final class BodyDetailExtras {
    private static final DetailedRetouch.Zone[] EMPTY = new DetailedRetouch.Zone[0];

    static DetailedRetouch.Zone[][] regions(Guide.Pose pose, float aspect) {
        DetailedRetouch.Zone[][] parts = {EMPTY, EMPTY, EMPTY, EMPTY, EMPTY};
        if (!Float.isFinite(aspect) || aspect <= 0 || pose == null || !pose.person) return parts;
        float shoulders = reliableSpan(pose, 5, 6, aspect);
        float hips = reliableSpan(pose, 11, 12, aspect);
        // Partial torso and side views can have only one reliable width reference.
        float scale = Math.max(shoulders, hips * 1.15f);
        if (scale < .045f || scale > .91f) return parts;
        parts[0] = limbs(pose, aspect, 5, 7, scale * .23f, .53f);
        parts[1] = limbs(pose, aspect, 7, 9, scale * .185f, .48f);
        parts[2] = limbs(pose, aspect, 11, 13, scale * .32f, .43f);
        parts[3] = limbs(pose, aspect, 13, 15, scale * .25f, .45f);
        if (shoulders >= .045f) {
            float dx = pose.p[6][1] - pose.p[5][1];
            float dy = (pose.p[6][0] - pose.p[5][0]) / aspect;
            // Tilting the edited shoulder line relative to the photo horizon would fail on a tilted camera.
            float axis = (float)Math.atan2(dy, dx);
            if (Math.cos(axis) < 0) axis += (float)Math.PI;
            parts[4] = new DetailedRetouch.Zone[2];
            for (int side = 0; side < 2; side++) {
                float[] joint = pose.p[5 + side];
                parts[4][side] = new DetailedRetouch.Zone(joint[1], joint[0], shoulders * .37f,
                        shoulders * .29f, axis, 0);
            }
        }
        return parts;
    }

    private static DetailedRetouch.Zone[] limbs(Guide.Pose p, float aspect, int start, int end,
                                                 float radius, float center) {
        List<DetailedRetouch.Zone> zones = new ArrayList<>(2);
        for (int side = 0; side < 2; side++) {
            float length = reliableSpan(p, start + side, end + side, aspect);
            if (length < .032f || !Float.isFinite(length)) continue;
            float[] a = p.p[start + side], b = p.p[end + side];
            float dx = b[1] - a[1], dy = b[0] - a[0];
            float axis = (float)Math.atan2(-dx, dy / aspect);
            zones.add(new DetailedRetouch.Zone(a[1] + center * dx, a[0] + center * dy,
                    Math.min(radius, length * .56f), length * .50f, axis, 0));
        }
        return zones.toArray(EMPTY);
    }

    private static float reliableSpan(Guide.Pose p, int a, int b, float aspect) {
        if (!p.has(a) || !p.has(b) || p.p[a][2] < .48f || p.p[b][2] < .48f) return 0;
        return (float)Math.hypot(p.p[a][1] - p.p[b][1], (p.p[a][0] - p.p[b][0]) / aspect);
    }

    private BodyDetailExtras() {}
}
