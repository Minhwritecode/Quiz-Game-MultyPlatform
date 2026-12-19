// Run in an empty Unity 6 project under Assets/Editor with
// -batchmode -executeMethod ForgeMotion.Bake -quit -forgeOutput <path/to/motion.json>
using System;
using System.IO;
using UnityEngine;

public static class ForgeMotion
{
    [Serializable] class Motion {
        public int fps = 60;
        public int contactFrame = 18;
        public float[] degrees = new float[43];
        public float gravity = Physics.gravity.y;
        public Vector3[] sparks = new Vector3[36];
    }

    static float Round(float x) => Mathf.Round(x * 1000f) / 1000f;

    public static void Bake() {
        var args = Environment.GetCommandLineArgs();
        var data = new Motion();
        // Negative wind-up, accelerating swing, impact, damped rebound, recovery.
        var swing = new AnimationCurve(new Keyframe(0, -16), new Keyframe(7, -23),
            new Keyframe(18, 0, 4, -2), new Keyframe(24, -7), new Keyframe(29, -5),
            new Keyframe(42, -16));
        for (int i = 0; i < data.degrees.Length; ++i) data.degrees[i] = Round(swing.Evaluate(i));
        var previous = UnityEngine.Random.state;
        UnityEngine.Random.InitState(391);
        for (int i = 0; i < data.sparks.Length; ++i) {
            Vector3 v = UnityEngine.Random.onUnitSphere;
            v.y = Mathf.Abs(v.y) + .12f;
            v *= UnityEngine.Random.Range(1.5f,4.5f);
            data.sparks[i] = new Vector3(Round(v.x), Round(v.y), Round(v.z));
        }
        UnityEngine.Random.state = previous;
        File.WriteAllText(args[Array.IndexOf(args, "-forgeOutput")+1], JsonUtility.ToJson(data,true));
    }
}
