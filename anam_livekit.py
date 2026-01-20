API_KEY = "YmJmOGViNDktZjJjNC00NWIwLWEyNGItZDc5NmQyNzQ2MjY3OlRmd21QZG9ITk80VDlSc0kySnNsbVZ2SjMxVVlpSGVDQlZLc2JqMkpkS1k9"

import os
from livekit.agents import Agent, AgentSession, JobContext, WorkerOptions, cli
# from livekit.agents.inference.tts import CartesiaModels
from livekit.plugins import openai, anam, cartesia

async def entrypoint(ctx: JobContext):
    await ctx.connect()

    # Create agent session with OpenAI Realtime
    session = AgentSession(
        llm=openai.realtime.RealtimeModel(voice="alloy"),
        tts=cartesia.TTS(
            model="sonic-3",
            api_key="sk_car_y6SgM675GS7aFmW3CuCzkG",
            voice="a0a74c5a-032d-4eb9-bc2b-25e7ba32c91e"
        )
    )

    # Configure Anam avatar
    avatar = anam.AvatarSession(
        persona_config=anam.PersonaConfig(
            name="Mia",
            avatarId="edf6fdcb-acab-44b8-b974-ded72665ee26",
        ),
        api_key=API_KEY,
    )

    # Start the avatar and agent
    await avatar.start(session, room=ctx.room)
    await session.start(
        agent=Agent(instructions="You are a helpful assistant."),
        room=ctx.room,
    )

    # Generate initial greeting
    await session.generate_reply(instructions="Say hello to the user in english")
    await session.say("Hello, how are you?")
    await session.say("Paagal saale, chomu. Bohot Maarunga")

if __name__ == "__main__":
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))