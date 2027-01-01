package io.github.revenge.plugins;
import kotlin.Unit; import kotlin.jvm.functions.Function1;
public final class PluginBuilder { public void start(Function1<? super PluginScope, Unit> b) {} public void stop(Function1<? super PluginScope, Unit> b) {} }
