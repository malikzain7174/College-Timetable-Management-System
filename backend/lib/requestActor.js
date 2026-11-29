const { AsyncLocalStorage } = require("node:async_hooks");

const actorContext = new AsyncLocalStorage();

function runAsActor(user, next) {
    return actorContext.run({
        userId: user?.userId ?? null,
        username: user?.username ?? null
    }, next);
}

function currentActor() {
    return actorContext.getStore() || { userId: null, username: null };
}

module.exports = { runAsActor, currentActor };
