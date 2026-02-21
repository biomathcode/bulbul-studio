import { SarvamAIClient } from "sarvamai";



export function createSarvamClient(apiSubscriptionKey: string) {
    return new SarvamAIClient({
        apiSubscriptionKey
    });
}

