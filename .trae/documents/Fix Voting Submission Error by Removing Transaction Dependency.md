Based on the analysis, the error "投票提交失败，请稍后重试" (Voting submission failed, please try again later) is a generic error caught in `VotingService.ts`. The most likely cause is the use of **MongoDB Transactions** (`withTransaction`) in the code. MongoDB transactions require the database to be configured as a **Replica Set**. If you are running a standalone MongoDB instance (which is common for local development or simple deployments), transaction operations will fail.

To resolve this and ensure the application works in all environments (standalone or replica set), I plan to remove the strict dependency on MongoDB transactions in `VotingService.ts`. The data consistency will still be reasonably maintained by the logic order and the existing Redis distributed lock.

### Plan: Refactor VotingService to Support Standalone MongoDB

1.  **Modify `src/services/VotingService.ts`**:
    *   **Update `submitVote` method**:
        *   Remove `mongoose.startSession()` and `session.withTransaction()` blocks.
        *   Execute database operations (save/update) directly without the `session` option.
        *   Keep the Redis distributed lock (`tryLock`) to prevent concurrent votes from the same user.
        *   Keep the Redis data synchronization logic.
    *   **Update `revokeVote` method**:
        *   Remove transaction wrapper.
        *   Execute delete operation directly.
    *   **Update `resetSessionVotes` method**:
        *   Remove transaction wrapper.
        *   Execute delete operation directly.

This change will make the voting function robust and compatible with your current database setup.