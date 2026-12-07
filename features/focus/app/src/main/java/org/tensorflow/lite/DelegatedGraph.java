package org.tensorflow.lite;

/** LiteRT 1.4 exposes this measurement within its package. A registered delegate can accept zero nodes. */
public final class DelegatedGraph {
    private DelegatedGraph(){}
    public static int operationCount(Interpreter model){return model.getExecutionPlanLength();}
}
