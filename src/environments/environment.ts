// Central app configuration.
// To point the app to a different backend (new port or a real server),
// change apiUrl here only — all services read from it.
export const environment = {
    apiUrl: 'http://localhost:5253/api', // for real
    //apiUrl: 'http://localhost:3000/api', //for mock

    // The AI assistant (ai/agent in the SMS-AABU/SMS repo)
    aiUrl: 'http://localhost:8100',
}; 