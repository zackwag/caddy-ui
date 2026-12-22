// The responses a session keeps open, such as live log streams, which last only
// as long as it does. `session` is { expires, connections: Set }.

export function watchConnection(session, res, now) {
    session.connections.add(res);
    const timer = setTimeout(() => res.end(), Math.max(0, session.expires - now()));
    timer.unref();
    const cleanup = () => { clearTimeout(timer); session.connections.delete(res); };
    res.once('close', cleanup);
    res.once('finish', cleanup);
}

// `except` is a response to leave open: the one reporting that the session ended.
export function endConnections(session, except) {
    for (const connection of session.connections) {
        if (connection !== except) {
            connection.end();
        }
    }
}
