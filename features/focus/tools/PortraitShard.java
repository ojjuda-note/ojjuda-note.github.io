import org.junit.runner.Description;
import org.junit.runner.JUnitCore;
import org.junit.runner.Request;
import org.junit.runner.Result;
import org.junit.runner.Runner;
import org.junit.runner.manipulation.Filter;
import org.junit.runner.notification.Failure;

/** Partition the discovered JUnit tree without parsing or rewriting test sources. */
public final class PortraitShard {
    public static void main(String[] args) {
        // As in JUnitCore.main, do not wait for Android worker threads on success or failure.
        try {
            System.exit(run(args) ? 0 : 1);
        } catch (Exception e) {
            e.printStackTrace();
            System.exit(1);
        }
    }

    private static boolean run(String[] args) throws Exception {
        int index = Integer.parseInt(args[0]);
        int count = Integer.parseInt(args[1]);
        Class<?>[] classes = new Class<?>[args.length - 2];
        for (int i = 0; i < classes.length; i++) classes[i] = Class.forName(args[i + 2]);
        Runner suite = Request.classes(classes).getRunner();
        int total = suite.testCount();
        Filter shard = new Filter() {
            @Override public String describe() { return "portrait shard " + (index + 1); }
            @Override public boolean shouldRun(Description d) {
                return !d.isTest() || Math.floorMod(d.getDisplayName().hashCode(), count) == index;
            }
        };
        shard.apply(suite);
        int expected = suite.testCount();
        Result result = new JUnitCore().run(suite);
        for (Failure failure : result.getFailures()) System.err.println(failure.getTrace());
        System.out.printf("Shard %d/%d: %d run, %d ignored, %d failed (%d discovered)%n",
                index + 1, count, result.getRunCount(), result.getIgnoreCount(),
                result.getFailureCount(), total);
        return result.wasSuccessful() && result.getRunCount() + result.getIgnoreCount() == expected;
    }
}
