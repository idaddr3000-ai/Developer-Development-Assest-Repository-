import type { ScriptCategory, ScriptLanguage } from '../types';

export interface StarterProjectScript {
  name: string;
  folder: string;
  language: ScriptLanguage;
  description: string;
  code: string;
}

export const PROJECT_STARTER_SCRIPTS: StarterProjectScript[] = [
  {
    name: 'PlayerMovement.cs',
    folder: 'Assets/Scripts/Player',
    language: 'csharp',
    description: 'Smooth CharacterController movement with sprinting, jumping, and coyote time.',
    code: `using UnityEngine;

[RequireComponent(typeof(CharacterController))]
public class PlayerMovement : MonoBehaviour
{
    [Header("Movement")]
    [SerializeField] private float walkSpeed = 5.5f;
    [SerializeField] private float sprintSpeed = 9.0f;
    [SerializeField] private float jumpHeight = 1.6f;
    [SerializeField] private float gravity = -19.62f;

    [Header("Ground Feel")]
    [SerializeField] private float coyoteTime = 0.14f;

    private CharacterController controller;
    private Vector3 velocity;
    private float coyoteTimer;

    private void Awake()
    {
        controller = GetComponent<CharacterController>();
    }

    private void Update()
    {
        bool grounded = controller.isGrounded;
        if (grounded)
        {
            coyoteTimer = coyoteTime;
            if (velocity.y < 0f) velocity.y = -2f;
        }
        else
        {
            coyoteTimer -= Time.deltaTime;
        }

        float moveX = Input.GetAxisRaw("Horizontal");
        float moveZ = Input.GetAxisRaw("Vertical");
        Vector3 move = (transform.right * moveX + transform.forward * moveZ).normalized;

        float speed = Input.GetKey(KeyCode.LeftShift) ? sprintSpeed : walkSpeed;
        controller.Move(move * speed * Time.deltaTime);

        if (Input.GetButtonDown("Jump") && coyoteTimer > 0f)
        {
            velocity.y = Mathf.Sqrt(jumpHeight * -2f * gravity);
            coyoteTimer = 0f;
        }

        velocity.y += gravity * Time.deltaTime;
        controller.Move(velocity * Time.deltaTime);
    }
}
`,
  },
  {
    name: 'ThirdPersonCamera.cs',
    folder: 'Assets/Scripts/Camera',
    language: 'csharp',
    description: 'Orbit camera with smooth damping and pitch clamping for 3D action games.',
    code: `using UnityEngine;

public class ThirdPersonCamera : MonoBehaviour
{
    [SerializeField] private Transform target;
    [SerializeField] private Vector3 offset = new Vector3(0f, 1.8f, 0f);
    [SerializeField] private float distance = 5.5f;
    [SerializeField] private float sensitivity = 3.2f;
    [SerializeField] private float smoothSpeed = 14f;
    [SerializeField] private float minPitch = -25f;
    [SerializeField] private float maxPitch = 65f;

    private float yaw;
    private float pitch = 15f;

    private void Start()
    {
        Cursor.lockState = CursorLockMode.Locked;
        Cursor.visible = false;
    }

    private void LateUpdate()
    {
        if (target == null) return;

        yaw += Input.GetAxis("Mouse X") * sensitivity;
        pitch -= Input.GetAxis("Mouse Y") * sensitivity;
        pitch = Mathf.Clamp(pitch, minPitch, maxPitch);

        Quaternion rotation = Quaternion.Euler(pitch, yaw, 0f);
        Vector3 focusPoint = target.position + offset;
        Vector3 desiredPosition = focusPoint - (rotation * Vector3.forward * distance);

        transform.position = Vector3.Lerp(transform.position, desiredPosition, smoothSpeed * Time.deltaTime);
        transform.LookAt(focusPoint);
    }
}
`,
  },
  {
    name: 'HealthSystem.cs',
    folder: 'Assets/Scripts/Combat',
    language: 'csharp',
    description: 'Reusable health component with events for UI bars, hit flashes, and death.',
    code: `using System;
using UnityEngine;

public class HealthSystem : MonoBehaviour
{
    [SerializeField] private int maxHealth = 100;
    public int CurrentHealth { get; private set; }

    public event Action<int, int> OnHealthChanged;
    public event Action OnDied;

    private bool isDead;

    private void Awake()
    {
        CurrentHealth = maxHealth;
        OnHealthChanged?.Invoke(CurrentHealth, maxHealth);
    }

    public void TakeDamage(int amount)
    {
        if (isDead || amount <= 0) return;

        CurrentHealth = Mathf.Max(0, CurrentHealth - amount);
        OnHealthChanged?.Invoke(CurrentHealth, maxHealth);

        if (CurrentHealth == 0)
        {
            isDead = true;
            OnDied?.Invoke();
        }
    }

    public void Heal(int amount)
    {
        if (isDead || amount <= 0) return;

        CurrentHealth = Mathf.Min(maxHealth, CurrentHealth + amount);
        OnHealthChanged?.Invoke(CurrentHealth, maxHealth);
    }
}
`,
  },
  {
    name: 'GameAudioManager.cs',
    folder: 'Assets/Scripts/Audio',
    language: 'csharp',
    description: 'Persistent singleton audio controller for sound effects and background music.',
    code: `using UnityEngine;

public class GameAudioManager : MonoBehaviour
{
    public static GameAudioManager Instance { get; private set; }

    [SerializeField] private AudioSource sfxSource;
    [SerializeField] private AudioSource musicSource;

    private void Awake()
    {
        if (Instance != null && Instance != this)
        {
            Destroy(gameObject);
            return;
        }
        Instance = this;
        DontDestroyOnLoad(gameObject);
    }

    public void PlaySfx(AudioClip clip, float volume = 1f)
    {
        if (clip == null || sfxSource == null) return;
        sfxSource.PlayOneShot(clip, Mathf.Clamp01(volume));
    }

    public void PlayMusic(AudioClip track, bool loop = true)
    {
        if (track == null || musicSource == null) return;
        if (musicSource.clip == track && musicSource.isPlaying) return;

        musicSource.clip = track;
        musicSource.loop = loop;
        musicSource.Play();
    }
}
`,
  },
];

export interface StarterCommunityScript {
  title: string;
  fileName: string;
  category: ScriptCategory;
  unityVersion: string;
  description: string;
  code: string;
}

export const COMMUNITY_STARTER_SCRIPTS: StarterCommunityScript[] = [
  {
    title: 'Coyote-Time 2D Platformer Controller',
    fileName: 'Platformer2DController.cs',
    category: 'Movement',
    unityVersion: 'Unity 6 (6000.0)',
    description: 'Crisp Rigidbody2D movement with jump buffering, coyote time, and ground check.',
    code: `using UnityEngine;

[RequireComponent(typeof(Rigidbody2D))]
public class Platformer2DController : MonoBehaviour
{
    [SerializeField] private float moveSpeed = 7.5f;
    [SerializeField] private float jumpForce = 13.5f;
    [SerializeField] private Transform groundCheck;
    [SerializeField] private float checkRadius = 0.2f;
    [SerializeField] private LayerMask groundLayer;

    private Rigidbody2D rb;
    private float moveInput;
    private float coyoteCounter;
    private float jumpBufferCounter;

    private void Awake() => rb = GetComponent<Rigidbody2D>();

    private void Update()
    {
        moveInput = Input.GetAxisRaw("Horizontal");

        bool grounded = Physics2D.OverlapCircle(groundCheck.position, checkRadius, groundLayer);
        coyoteCounter = grounded ? 0.12f : coyoteCounter - Time.deltaTime;
        jumpBufferCounter = Input.GetButtonDown("Jump") ? 0.12f : jumpBufferCounter - Time.deltaTime;

        if (coyoteCounter > 0f && jumpBufferCounter > 0f)
        {
            rb.linearVelocity = new Vector2(rb.linearVelocity.x, jumpForce);
            jumpBufferCounter = 0f;
            coyoteCounter = 0f;
        }
    }

    private void FixedUpdate()
    {
        rb.linearVelocity = new Vector2(moveInput * moveSpeed, rb.linearVelocity.y);
    }
}
`,
  },
  {
    title: 'Generic Object Pool Utility',
    fileName: 'ObjectPool.cs',
    category: 'Utility',
    unityVersion: 'Unity 2022.3 LTS',
    description: 'Zero-GC pooling queue for bullets, particles, enemies, and loot drops.',
    code: `using System.Collections.Generic;
using UnityEngine;

public class ObjectPool : MonoBehaviour
{
    [SerializeField] private GameObject prefab;
    [SerializeField] private int initialSize = 20;

    private readonly Queue<GameObject> pool = new Queue<GameObject>();

    private void Awake()
    {
        for (int i = 0; i < initialSize; i++)
        {
            GameObject instance = Instantiate(prefab, transform);
            instance.SetActive(false);
            pool.Enqueue(instance);
        }
    }

    public GameObject Spawn(Vector3 position, Quaternion rotation)
    {
        GameObject item = pool.Count > 0 ? pool.Dequeue() : Instantiate(prefab, transform);
        item.transform.SetPositionAndRotation(position, rotation);
        item.SetActive(true);
        return item;
    }

    public void Recycle(GameObject item)
    {
        item.SetActive(false);
        pool.Enqueue(item);
    }
}
`,
  },
  {
    title: 'Camera Shake Impulse Helper',
    fileName: 'CameraShake.cs',
    category: 'Camera',
    unityVersion: 'Unity 6 (6000.0)',
    description: 'Add punchy impact shake to explosions, sword hits, or footsteps.',
    code: `using System.Collections;
using UnityEngine;

public class CameraShake : MonoBehaviour
{
    private Vector3 restLocalPosition;
    private Coroutine activeShake;

    private void Awake() => restLocalPosition = transform.localPosition;

    public void Trigger(float duration = 0.18f, float magnitude = 0.15f)
    {
        if (activeShake != null) StopCoroutine(activeShake);
        activeShake = StartCoroutine(ShakeRoutine(duration, magnitude));
    }

    private IEnumerator ShakeRoutine(float duration, float magnitude)
    {
        float elapsed = 0f;
        while (elapsed < duration)
        {
            float damper = 1f - (elapsed / duration);
            Vector2 offset = Random.insideUnitCircle * (magnitude * damper);
            transform.localPosition = restLocalPosition + new Vector3(offset.x, offset.y, 0f);
            elapsed += Time.deltaTime;
            yield return null;
        }
        transform.localPosition = restLocalPosition;
        activeShake = null;
    }
}
`,
  },
  {
    title: 'Simple Slot Inventory System',
    fileName: 'InventorySystem.cs',
    category: 'Inventory',
    unityVersion: 'Unity 2022.3 LTS',
    description: 'Lightweight stackable item dictionary with change event for UI refresh.',
    code: `using System;
using System.Collections.Generic;
using UnityEngine;

public class InventorySystem : MonoBehaviour
{
    [SerializeField] private int maxSlots = 16;
    private readonly Dictionary<string, int> items = new Dictionary<string, int>();

    public event Action OnInventoryUpdated;

    public bool AddItem(string itemId, int quantity = 1)
    {
        if (string.IsNullOrEmpty(itemId) || quantity <= 0) return false;
        if (!items.ContainsKey(itemId) && items.Count >= maxSlots) return false;

        items[itemId] = items.TryGetValue(itemId, out int current) ? current + quantity : quantity;
        OnInventoryUpdated?.Invoke();
        return true;
    }

    public bool RemoveItem(string itemId, int quantity = 1)
    {
        if (!items.TryGetValue(itemId, out int current) || current < quantity) return false;

        int remaining = current - quantity;
        if (remaining <= 0) items.Remove(itemId);
        else items[itemId] = remaining;

        OnInventoryUpdated?.Invoke();
        return true;
    }

    public int GetCount(string itemId) => items.TryGetValue(itemId, out int c) ? c : 0;
}
`,
  },
  {
    title: 'Enemy Waypoint Patrol AI',
    fileName: 'EnemyPatrolAI.cs',
    category: 'Combat',
    unityVersion: 'Unity 2022.3 LTS',
    description: 'NavMeshAgent patrol loop with player detection radius and chase transition.',
    code: `using UnityEngine;
using UnityEngine.AI;

[RequireComponent(typeof(NavMeshAgent))]
public class EnemyPatrolAI : MonoBehaviour
{
    [SerializeField] private Transform[] waypoints;
    [SerializeField] private Transform player;
    [SerializeField] private float sightRange = 10f;

    private NavMeshAgent agent;
    private int currentIndex;

    private void Awake() => agent = GetComponent<NavMeshAgent>();

    private void Update()
    {
        if (player != null && Vector3.Distance(transform.position, player.position) <= sightRange)
        {
            agent.SetDestination(player.position);
            return;
        }

        if (waypoints == null || waypoints.Length == 0) return;

        if (!agent.pathPending && agent.remainingDistance < 0.6f)
        {
            currentIndex = (currentIndex + 1) % waypoints.Length;
            agent.SetDestination(waypoints[currentIndex].position);
        }
    }
}
`,
  },
];
