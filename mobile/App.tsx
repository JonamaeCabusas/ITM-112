import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  ActivityIndicator,
  ImageBackground,
  Pressable,
  Platform,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import {
  ApiError,
  api,
  securityQuestions,
  type AdminAccount,
  type Course,
  type Post,
  type SecurityQuestion,
  type Student,
  type User,
} from "./api";

type SectionName = "People" | "Campus Feed";
type AuthMode = "login" | "register" | "recover";

const TOKEN_KEY = "itm112_api_token";
const sections: SectionName[] = ["People", "Campus Feed"];

function messageFrom(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

function Field({
  label,
  value,
  onChangeText,
  secureTextEntry = false,
  multiline = false,
  keyboardType,
  autoCapitalize = "none",
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  secureTextEntry?: boolean;
  multiline?: boolean;
  keyboardType?: "default" | "email-address" | "phone-pad";
  autoCapitalize?: "none" | "sentences";
}) {
  const [passwordVisible, setPasswordVisible] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={secureTextEntry ? styles.passwordInputContainer : undefined}>
        <TextInput
          accessibilityLabel={label}
          autoCapitalize={autoCapitalize}
          keyboardType={keyboardType}
          multiline={multiline}
          onChangeText={onChangeText}
          placeholder={label}
          placeholderTextColor="#b0b0b0"
          secureTextEntry={secureTextEntry && !passwordVisible}
          style={[styles.input, multiline && styles.multiline, secureTextEntry && styles.passwordInput]}
          value={value}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={passwordVisible ? "Hide password" : "Show password"}
            hitSlop={8}
            onPress={() => setPasswordVisible((visible) => !visible)}
            style={styles.passwordToggle}
          >
            <Ionicons
              name={passwordVisible ? "eye-off-outline" : "eye-outline"}
              size={20}
              color="#75c3ff"
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  disabled = false,
  secondary = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        secondary && styles.secondaryButton,
        disabled && styles.disabledButton,
      ]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>
        {label}
      </Text>
    </Pressable>
  );
}

function SecurityQuestionPicker({
  value,
  onChange,
}: {
  value: SecurityQuestion;
  onChange: (value: SecurityQuestion) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>Recovery question</Text>
      <View style={styles.questionOptions}>
        {securityQuestions.map((question) => {
          const selected = value === question.value;
          return (
            <Pressable
              key={question.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(question.value)}
              style={[styles.questionOption, selected && styles.selectedCourse]}
            >
              <Text style={[styles.courseOptionText, selected && styles.selectedCourseText]}>
                {question.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [registrationCoursesLoading, setRegistrationCoursesLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [section, setSection] = useState<SectionName>("People");
  const [notice, setNotice] = useState("");
  const [students, setStudents] = useState<Student[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);

  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [registrationCourseIds, setRegistrationCourseIds] = useState<number[]>([]);
  const [securityQuestion, setSecurityQuestion] =
    useState<SecurityQuestion>(securityQuestions[0].value);
  const [securityAnswer, setSecurityAnswer] = useState("");

  const [editingAccount, setEditingAccount] = useState<AdminAccount | null>(null);
  const [openAccountMenuId, setOpenAccountMenuId] = useState<number | null>(null);
  const [openPostMenuId, setOpenPostMenuId] = useState<number | null>(null);
  const [accountName, setAccountName] = useState("");
  const [accountEmail, setAccountEmail] = useState("");
  const [accountContactNumbers, setAccountContactNumbers] = useState<Record<number, string>>({});
  const [accountNewContactNumber, setAccountNewContactNumber] = useState("");
  const [accountCourseIds, setAccountCourseIds] = useState<number[]>([]);
  const [postTitle, setPostTitle] = useState("");
  const [postBody, setPostBody] = useState("");
  const [postSearch, setPostSearch] = useState("");
  const [editingPost, setEditingPost] = useState<Post | null>(null);
  const [postComposerOpen, setPostComposerOpen] = useState(false);
  const [postAttachment, setPostAttachment] =
    useState<ImagePicker.ImagePickerAsset | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<number, string>>({});

  // Keep the sign-in token in tab storage on web and secure device storage on phones.
  const getSavedToken = () =>
    Platform.OS === "web"
      ? Promise.resolve(globalThis.sessionStorage.getItem(TOKEN_KEY))
      : SecureStore.getItemAsync(TOKEN_KEY);
  const saveToken = (value: string) =>
    Platform.OS === "web"
      ? Promise.resolve(globalThis.sessionStorage.setItem(TOKEN_KEY, value))
      : SecureStore.setItemAsync(TOKEN_KEY, value);
  const removeSavedToken = () =>
    Platform.OS === "web"
      ? Promise.resolve(globalThis.sessionStorage.removeItem(TOKEN_KEY))
      : SecureStore.deleteItemAsync(TOKEN_KEY);

  useEffect(() => {
    if (authMode !== "register") {
      return;
    }

    let active = true;
    setRegistrationCoursesLoading(true);
    api.registrationCourses()
      .then((response) => {
        if (active) {
          setCourses(response.data);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setNotice(messageFrom(error));
        }
      })
      .finally(() => {
        if (active) {
          setRegistrationCoursesLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [authMode]);

  const refresh = useCallback(async (apiToken: string, search = "", isAdmin = false) => {
    setLoading(true);
    try {
      // Load the main screens together; only admins need the full account list.
      const [studentResponse, courseResponse, postResponse] =
        await Promise.all([
          api.students(apiToken),
          api.courses(apiToken),
          api.posts(apiToken, search),
        ]);
      const accountResponse = isAdmin
        ? await api.users(apiToken)
        : { data: [] as AdminAccount[] };
      setStudents(studentResponse.data);
      setCourses(courseResponse.data);
      setPosts(postResponse.data);
      setAccounts(accountResponse.data);
    } finally {
      setLoading(false);
    }
  }, []);

  function changeAuthMode(mode: AuthMode) {
    setAuthMode(mode);
    setNotice("");
    setPassword("");
    setPasswordConfirmation("");
    setSecurityAnswer("");
    if (mode === "register") {
      setRegistrationCourseIds([]);
    }
  }

  useEffect(() => {
    let active = true;
    getSavedToken()
      .then((savedToken) => {
        if (active && savedToken) {
          setToken(savedToken);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setNotice(messageFrom(error));
          if (error instanceof ApiError && error.status === 401) {
            removeSavedToken()
              .then(() => {
                if (active) {
                  setToken(null);
                  setUser(null);
                }
              })
              .catch((storageError: unknown) => {
                if (active) {
                  setNotice(messageFrom(storageError));
                }
              });
          }
        }
      })
      .finally(() => {
        if (active) {
          setReady(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!token) {
      return;
    }

    let active = true;
    setLoading(true);
    api.currentUser(token)
      .then(async (userResponse) => {
        if (active) {
          setUser(userResponse.data);
        }
        if (userResponse.data.has_security_question) {
          await refresh(token, "", userResponse.data.role === "admin");
        }
      })
      .catch(async (error: unknown) => {
        if (!active) {
          return;
        }

        setNotice(messageFrom(error));
        if (error instanceof ApiError && error.status === 401) {
          try {
            await removeSavedToken();
            if (active) {
              setToken(null);
              setUser(null);
              setStudents([]);
              setCourses([]);
              setPosts([]);
              setAccounts([]);
              setAuthMode("login");
              setNotice("Your saved sign-in expired. Please sign in again.");
            }
          } catch (storageError) {
            if (active) {
              setNotice(messageFrom(storageError));
            }
          }
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [refresh, token]);

  async function submitAuth() {
    if (authMode === "register" && registrationCourseIds.length === 0) {
      setNotice("Select at least one course to create your account.");
      return;
    }

    setBusy(true);
    setNotice("");
    try {
      const response =
        authMode === "login"
          ? await api.login(username, password)
          : await api.register({
              name,
              username,
              email,
              phone_number: phoneNumber,
              course_ids: registrationCourseIds,
              security_question: securityQuestion,
              security_answer: securityAnswer,
              password,
              password_confirmation: passwordConfirmation,
            });
      // Save the token before loading any screen that needs an authenticated API call.
      await saveToken(response.token);
      setUser(response.data);
      setToken(response.token);
      setPassword("");
      setPasswordConfirmation("");
      if (authMode === "register") {
        setPhoneNumber("");
        setRegistrationCourseIds([]);
        setSecurityAnswer("");
      }
    } catch (error) {
      setNotice(messageFrom(error));
    } finally {
      setBusy(false);
    }
  }

  async function submitPasswordReset() {
    setBusy(true);
    setNotice("");
    try {
      await api.resetPassword(
        username,
        securityQuestion,
        securityAnswer,
        password,
        passwordConfirmation,
      );
      setToken(null);
      setUser(null);
      setPassword("");
      setPasswordConfirmation("");
      setSecurityAnswer("");
      setAuthMode("login");

      try {
        await removeSavedToken();
        setNotice("Your password has been reset. Sign in with your new password.");
      } catch (error) {
        setNotice(`Password reset, but this browser session could not be cleared: ${messageFrom(error)}`);
      }
    } catch (error) {
      setNotice(messageFrom(error));
    } finally {
      setBusy(false);
    }
  }

  async function submitRecoveryQuestion() {
    if (!token) {
      return;
    }

    setBusy(true);
    setNotice("");
    try {
      const response = await api.setRecoveryQuestion(
        token,
        securityQuestion,
        securityAnswer,
      );
      setUser(response.data);
      setSecurityAnswer("");
      setNotice("Your recovery question has been saved.");
    } catch (error) {
      setNotice(messageFrom(error));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!token) {
      return;
    }
    setBusy(true);
    try {
      await removeSavedToken();
    } catch (error) {
      setNotice(`Could not clear the saved sign-in: ${messageFrom(error)}`);
      setBusy(false);
      return;
    }

    setToken(null);
    setUser(null);
    setStudents([]);
    setCourses([]);
    setPosts([]);
    setAccounts([]);
    setPhoneNumber("");
    setRegistrationCourseIds([]);
    setEditingPost(null);
    setOpenPostMenuId(null);
    setPostComposerOpen(false);
    setPostTitle("");
    setPostBody("");
    setPostAttachment(null);
    setAuthMode("login");
    setNotice("You have signed out on this device.");
    setBusy(false);

    // Clear the phone's session even if the server is offline; report revocation failures.
    void api.logout(token).catch((error: unknown) => {
      setNotice(`You signed out on this device, but the server could not revoke the token: ${messageFrom(error)}`);
    });
  }

  async function submitAction(action: () => Promise<unknown>, success: string) {
    if (!token) {
      return false;
    }
    setBusy(true);
    setNotice("");
    try {
      await action();
      setNotice(success);
      try {
        // Refresh from the server so every screen shows the saved database values.
        await refresh(token, postSearch, user?.role === "admin");
      } catch (error) {
        setNotice(`${success} The list could not be refreshed: ${messageFrom(error)}`);
      }
      return true;
    } catch (error) {
      setNotice(messageFrom(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function toggleAccountCourse(courseId: number) {
    setAccountCourseIds((selected) =>
      selected.includes(courseId)
        ? selected.filter((id) => id !== courseId)
        : [...selected, courseId],
    );
  }

  function toggleRegistrationCourse(courseId: number) {
    setRegistrationCourseIds((selected) =>
      selected.includes(courseId)
        ? selected.filter((id) => id !== courseId)
        : [...selected, courseId],
    );
  }

  function beginAccountEdit(account: AdminAccount) {
    setEditingAccount(account);
    setAccountName(account.name);
    setAccountEmail(account.email);
    setAccountNewContactNumber("");
    setAccountContactNumbers(
      account.contacts.reduce<Record<number, string>>((numbers, contact) => {
        if (contact.phone) {
          numbers[contact.id] = contact.phone.phone_number;
        }
        return numbers;
      }, {}),
    );
    setAccountCourseIds(account.student?.courses.map((course) => course.id) ?? []);
  }

  function saveAccount() {
    if (!token || !editingAccount) {
      return;
    }

    submitAction(
      () =>
        api.updateUser(token, editingAccount.id, {
          name: accountName,
          email: accountEmail,
          contacts: editingAccount.contacts.reduce<Array<{ id: number; phone_number: string }>>(
            (updates, contact) => {
              if (contact.phone) {
                updates.push({
                  id: contact.id,
                  phone_number: accountContactNumbers[contact.id] ?? contact.phone.phone_number,
                });
              }
              return updates;
            },
            [],
          ),
          // A first number is allowed only on the signed-in admin's own account.
          ...(user?.role === "admin"
            && editingAccount.id === user.id
            && !editingAccount.contacts.some((contact) => contact.phone)
            && accountNewContactNumber.trim()
            ? { contact_phone_number: accountNewContactNumber.trim() }
            : {}),
          course_ids: accountCourseIds,
        }),
      "Account updated.",
    ).then((saved) => {
      if (saved) {
        setEditingAccount(null);
      }
    });
  }

  function setAccountActive(account: AdminAccount, active: boolean) {
    if (!token) {
      return;
    }

    submitAction(
      () =>
        active
          ? api.updateUser(token, account.id, { is_active: true })
          : api.deactivateUser(token, account.id),
      active ? "Account reactivated." : "Account deactivated.",
    );
  }

  function requestAccountDeactivation(account: AdminAccount) {
    const deactivate = () => setAccountActive(account, false);

    if (Platform.OS === "web") {
      if (globalThis.confirm(`Deactivate ${account.name}? Their account data will be preserved.`)) {
        deactivate();
      }

      return;
    }

    Alert.alert("Deactivate account", `Deactivate ${account.name}? Their data will be preserved.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Deactivate", style: "destructive", onPress: deactivate },
    ]);
  }

  async function choosePostAttachment() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.85,
      });

      if (!result.canceled) {
        setPostAttachment(result.assets[0] ?? null);
      }
    } catch (error) {
      setNotice(messageFrom(error));
    }
  }

  function resetPostForm() {
    setEditingPost(null);
    setPostTitle("");
    setPostBody("");
    setPostAttachment(null);
    setPostComposerOpen(false);
  }

  function submitPost() {
    if (!token || user?.role !== "admin") {
      return;
    }

    // Reuse the edit endpoint when updating; otherwise create a new post.
    const action = () =>
      editingPost
        ? api.updatePost(token, editingPost.id, postTitle, postBody, postAttachment)
        : api.createPost(token, postTitle, postBody, postAttachment);

    submitAction(action, editingPost ? "Post updated." : "Post published.").then(
      (saved) => {
        if (saved) {
          resetPostForm();
        }
      },
    );
  }

  function editPost(post: Post) {
    setEditingPost(post);
    setPostTitle(post.title);
    setPostBody(post.body);
    setPostAttachment(null);
    setPostComposerOpen(true);
  }

  function removePost(post: Post) {
    if (!token) {
      return;
    }

    const remove = () => {
      submitAction(() => api.deletePost(token, post.id), "Post deleted.").then(
        (deleted) => {
          if (deleted && editingPost?.id === post.id) {
            resetPostForm();
          }
        },
      );
    };

    if (Platform.OS === "web") {
      if (globalThis.confirm(`Delete "${post.title}"?`)) {
        remove();
      }

      return;
    }

    Alert.alert("Delete post", `Delete "${post.title}"?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: remove },
    ]);
  }

  async function searchPosts() {
    if (!token) {
      return;
    }

    setLoading(true);
    setNotice("");
    try {
      const response = await api.posts(token, postSearch);
      setPosts(response.data);
    } catch (error) {
      setNotice(messageFrom(error));
    } finally {
      setLoading(false);
    }
  }

  async function refreshDashboard() {
    if (!token) {
      return;
    }

    setNotice("");
    try {
      await refresh(token, postSearch, user?.role === "admin");
    } catch (error) {
      setNotice(messageFrom(error));
    }
  }

  if (!ready) {
    return (
      <ImageBackground source={require("./assets/bg.jpg")} resizeMode="cover" style={styles.background}>
        <View pointerEvents="none" style={styles.backdrop} />
        <SafeAreaView style={styles.centered}>
          <ActivityIndicator size="large" color="#4facfe" />
        </SafeAreaView>
      </ImageBackground>
    );
  }

  if (!token) {
    return (
      <ImageBackground source={require("./assets/bg.jpg")} resizeMode="cover" style={styles.background}>
        <View pointerEvents="none" style={styles.backdrop} />
        <SafeAreaView style={styles.safeArea}>
          <ScrollView contentContainerStyle={styles.authContainer}>
            <Text style={styles.eyebrow}>NCC</Text>
            <Text style={styles.title}>
              {authMode === "login"
                ? "Welcome to CampusConnect"
                : authMode === "register"
                  ? "Join CampusConnect"
                  : "Recover your password"}
            </Text>
            <Text style={styles.subtitle}>
              {authMode === "recover"
                ? "Enter your username and the recovery question and answer you chose. Email is not used for password recovery."
                : authMode === "register"
                  ? "Create your account, choose your course(s), and set a recovery question. New passwords need at least 12 characters, uppercase and lowercase letters, a number, and a symbol."
                  : "Find student and course information, your contacts, and community updates. Forgot your password? Recover it with your security question."}
            </Text>
            <View style={styles.card}>
              {authMode === "register" && (
                <>
                  <Field label="Name" value={name} onChangeText={setName} autoCapitalize="sentences" />
                  <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" />
                  <Field label="Phone number" value={phoneNumber} onChangeText={setPhoneNumber} keyboardType="phone-pad" />
                  <View style={styles.field}>
                    <Text style={styles.fieldLabel}>Select your course(s)</Text>
                    <View style={styles.courseOptions}>
                      {courses.map((course) => {
                        const selected = registrationCourseIds.includes(course.id);
                        return (
                          <Pressable
                            key={course.id}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: selected }}
                            onPress={() => toggleRegistrationCourse(course.id)}
                            style={[styles.courseOption, selected && styles.selectedCourse]}
                          >
                            <Text style={[styles.courseOptionText, selected && styles.selectedCourseText]}>
                              {course.title}
                            </Text>
                          </Pressable>
                        );
                      })}
                      {registrationCoursesLoading && <Text style={styles.muted}>Loading courses...</Text>}
                      {!registrationCoursesLoading && courses.length === 0 && (
                        <Text style={styles.muted}>No courses are available. Please contact an administrator.</Text>
                      )}
                    </View>
                    {courses.length > 0 && registrationCourseIds.length === 0 && (
                      <Text style={styles.muted}>Select at least one course.</Text>
                    )}
                  </View>
                </>
              )}
              {authMode === "login" || authMode === "register" || authMode === "recover" ? (
                <Field label="Username" value={username} onChangeText={setUsername} />
              ) : null}
              {authMode === "login" || authMode === "register" ? (
                <>
                  <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
                </>
              ) : null}
              {authMode === "register" || authMode === "recover" ? (
                <>
                  <SecurityQuestionPicker
                    value={securityQuestion}
                    onChange={setSecurityQuestion}
                  />
                  <Field
                    label="Security answer"
                    value={securityAnswer}
                    onChangeText={setSecurityAnswer}
                    autoCapitalize="sentences"
                  />
                </>
              ) : null}
              {authMode === "recover" ? (
                <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry />
              ) : null}
              {(authMode === "register" || authMode === "recover") && (
                <Field
                  label="Confirm password"
                  value={passwordConfirmation}
                  onChangeText={setPasswordConfirmation}
                  secureTextEntry
                />
              )}
              {notice ? <Text style={styles.notice}>{notice}</Text> : null}
              <ActionButton
                label={
                  busy
                    ? "Please wait..."
                    : authMode === "login"
                      ? "Sign in"
                      : authMode === "register"
                        ? "Create account"
                        : "Reset password"
                }
                onPress={() =>
                  authMode === "recover" ? submitPasswordReset() : submitAuth()
                }
                disabled={
                  busy ||
                  (authMode === "register" &&
                    (registrationCoursesLoading ||
                      courses.length === 0 ||
                      registrationCourseIds.length === 0))
                }
              />
              {authMode === "login" ? (
                <Pressable
                  onPress={() => changeAuthMode("recover")}
                  style={styles.modeSwitch}
                >
                  <Text style={styles.linkText}>Forgot password?</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() =>
                  changeAuthMode(authMode === "login" ? "register" : "login")
                }
                style={styles.modeSwitch}
              >
                <Text style={styles.linkText}>
                  {authMode === "login"
                    ? "Create an account"
                    : authMode === "register"
                      ? "I already have an account"
                      : "Back to sign in"}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </SafeAreaView>
      </ImageBackground>
    );
  }

  if (user && !user.has_security_question) {
    return (
      <ImageBackground source={require("./assets/bg.jpg")} resizeMode="cover" style={styles.background}>
        <View pointerEvents="none" style={styles.backdrop} />
        <SafeAreaView style={styles.safeArea}>
          <ScrollView contentContainerStyle={styles.authContainer}>
            <Text style={styles.eyebrow}>NCC</Text>
            <Text style={styles.title}>Set up account recovery</Text>
            <Text style={styles.subtitle}>
              Choose a security question before continuing. You will need this answer to reset your password; email recovery is not available.
            </Text>
            <View style={styles.card}>
              <SecurityQuestionPicker
                value={securityQuestion}
                onChange={setSecurityQuestion}
              />
              <Field
                label="Security answer"
                value={securityAnswer}
                onChangeText={setSecurityAnswer}
                autoCapitalize="sentences"
              />
              {notice ? <Text style={styles.notice}>{notice}</Text> : null}
              <ActionButton
                label={busy ? "Please wait..." : "Save recovery question"}
                onPress={submitRecoveryQuestion}
                disabled={busy}
              />
              <ActionButton
                label="Sign out"
                onPress={signOut}
                disabled={busy}
                secondary
              />
            </View>
          </ScrollView>
        </SafeAreaView>
      </ImageBackground>
    );
  }

  return (
    <ImageBackground source={require("./assets/bg.jpg")} resizeMode="cover" style={styles.background}>
    <View pointerEvents="none" style={styles.backdrop} />
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={refreshDashboard}
            tintColor="#3157c8"
            colors={["#3157c8"]}
          />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>NCC</Text>
            <Text style={styles.title}>CampusConnect</Text>
            <Text style={styles.subtitle}>{user ? `Welcome, ${user.name}` : "Loading account..."}</Text>
          </View>
          <ActionButton label="Sign out" onPress={signOut} disabled={busy} secondary />
        </View>

        <View style={styles.tabs}>
          {sections.map((item) => (
            <Pressable
              key={item}
              onPress={() => setSection(item)}
              style={[styles.tab, section === item && styles.activeTab]}
            >
              <Text style={[styles.tabText, section === item && styles.activeTabText]}>
                {item}
              </Text>
            </Pressable>
          ))}
        </View>

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {loading ? <ActivityIndicator color="#3157c8" style={styles.loader} /> : null}

        {section === "People" && (
          user?.role === "admin" ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>NCC accounts</Text>
              <View style={styles.accountTableViewport}>
                <ScrollView
                  horizontal
                  nestedScrollEnabled
                  showsHorizontalScrollIndicator
                  style={styles.accountTableScroll}
                  contentContainerStyle={styles.accountTableScrollContent}
                >
                  <View style={styles.accountTable}>
                    <View style={[styles.accountTableRow, styles.accountTableHeaderRow]}>
                      <Text style={[styles.accountTableHeader, styles.accountNameColumn]}>Name</Text>
                      <Text style={[styles.accountTableHeader, styles.accountEmailColumn]}>Email</Text>
                      <Text style={[styles.accountTableHeader, styles.accountPhoneColumn]}>Contacts</Text>
                      <Text style={[styles.accountTableHeader, styles.accountCoursesColumn]}>Courses</Text>
                      <Text style={[styles.accountTableHeader, styles.accountActionsColumn]}>Actions</Text>
                    </View>
                    {accounts.map((account) => {
                      const isEditing = editingAccount?.id === account.id;

                      return (
                        <View
                          key={account.id}
                          style={[
                            styles.accountTableRow,
                            openAccountMenuId === account.id && styles.accountTableRowMenuOpen,
                          ]}
                        >
                          <View style={[styles.accountTableCell, styles.accountNameColumn]}>
                            {isEditing ? (
                              <Field label="Name" value={accountName} onChangeText={setAccountName} autoCapitalize="sentences" />
                            ) : (
                              <Text style={styles.accountCellText}>{account.name}</Text>
                            )}
                          </View>
                          <View style={[styles.accountTableCell, styles.accountEmailColumn]}>
                            {isEditing ? (
                              <Field label="Email" value={accountEmail} onChangeText={setAccountEmail} keyboardType="email-address" />
                            ) : (
                              <Text style={styles.accountCellText}>{account.email}</Text>
                            )}
                          </View>
                          <View style={[styles.accountTableCell, styles.accountPhoneColumn]}>
                            {isEditing ? (
                              account.contacts.some((contact) => contact.phone) ? (
                                account.contacts.map((contact) =>
                                  contact.phone ? (
                                    <Field
                                      key={contact.id}
                                      label={`Contact ${contact.name}`}
                                      value={accountContactNumbers[contact.id] ?? ""}
                                      onChangeText={(value) =>
                                        setAccountContactNumbers((current) => ({
                                          ...current,
                                          [contact.id]: value,
                                        }))
                                      }
                                      keyboardType="phone-pad"
                                    />
                                  ) : null,
                                )
                              ) : user?.role === "admin" && user.id === account.id ? (
                                <Field
                                  label="Add your contact number"
                                  value={accountNewContactNumber}
                                  onChangeText={setAccountNewContactNumber}
                                  keyboardType="phone-pad"
                                />
                              ) : (
                                <Text style={styles.accountCellText}>No phone number</Text>
                              )
                            ) : (
                              <Text style={styles.accountCellText}>
                                {account.contacts.map((contact) => contact.phone?.phone_number ?? "No phone number").join("\n") || "No phone number"}
                              </Text>
                            )}
                          </View>
                          <View style={[styles.accountTableCell, styles.accountCoursesColumn]}>
                            {isEditing ? (
                              <>
                                <Text style={styles.fieldLabel}>Assigned courses</Text>
                                <View style={styles.courseOptions}>
                                  {courses.map((course) => {
                                    const selected = accountCourseIds.includes(course.id);
                                    return (
                                      <Pressable
                                        key={course.id}
                                        onPress={() => toggleAccountCourse(course.id)}
                                        style={[styles.courseOption, selected && styles.selectedCourse]}
                                      >
                                        <Text style={[styles.courseOptionText, selected && styles.selectedCourseText]}>
                                          {course.title}
                                        </Text>
                                      </Pressable>
                                    );
                                  })}
                                  {courses.length === 0 && <Text style={styles.muted}>No courses available.</Text>}
                                </View>
                              </>
                            ) : (
                              <Text style={styles.accountCellText}>
                                {account.student?.courses.map((course) => course.title).join(", ") || "No courses assigned"}
                              </Text>
                            )}
                          </View>
                          <View style={[styles.accountTableCell, styles.accountActionsColumn]}>
                            {isEditing ? (
                              <View style={styles.accountActions}>
                                <ActionButton label="Save" onPress={saveAccount} disabled={busy} />
                                <ActionButton
                                  label="Cancel"
                                  onPress={() => setEditingAccount(null)}
                                  disabled={busy}
                                  secondary
                                />
                              </View>
                            ) : (
                              <View style={styles.accountMenuAnchor}>
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={`Actions for ${account.name}`}
                                  accessibilityState={{ expanded: openAccountMenuId === account.id }}
                                  disabled={busy}
                                  onPress={() =>
                                    setOpenAccountMenuId((openId) =>
                                      openId === account.id ? null : account.id,
                                    )
                                  }
                                  style={styles.accountMenuTrigger}
                                >
                                  <Ionicons name="ellipsis-horizontal" size={22} color="#eee" />
                                </Pressable>
                                {openAccountMenuId === account.id && (
                                  <View style={styles.accountMenu}>
                                    <Pressable
                                      accessibilityRole="button"
                                      onPress={() => {
                                        setOpenAccountMenuId(null);
                                        beginAccountEdit(account);
                                      }}
                                      style={styles.accountMenuItem}
                                    >
                                      <Text style={styles.accountMenuText}>Edit</Text>
                                    </Pressable>
                                    {account.is_active ? (
                                      <Pressable
                                        accessibilityRole="button"
                                        accessibilityState={{ disabled: account.id === user.id }}
                                        disabled={account.id === user.id}
                                        onPress={() => {
                                          setOpenAccountMenuId(null);
                                          requestAccountDeactivation(account);
                                        }}
                                        style={[
                                          styles.accountMenuItem,
                                          account.id === user.id && styles.accountMenuItemDisabled,
                                        ]}
                                      >
                                        <Text style={styles.accountMenuText}>Deactivate</Text>
                                      </Pressable>
                                    ) : (
                                      <Pressable
                                        accessibilityRole="button"
                                        onPress={() => {
                                          setOpenAccountMenuId(null);
                                          setAccountActive(account, true);
                                        }}
                                        style={styles.accountMenuItem}
                                      >
                                        <Text style={styles.accountMenuText}>Reactivate</Text>
                                      </Pressable>
                                    )}
                                  </View>
                                )}
                              </View>
                            )}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
              {accounts.length === 0 && <Text style={styles.empty}>No accounts found.</Text>}
            </View>
          ) : (
            <>
              {students.map((student) => (
                <View key={student.id} style={[styles.listCard, styles.profileDetailsCard]}>
                  <Text style={styles.profileSectionTitle}>Personal details</Text>
                  <View style={styles.profileDetailRow}>
                    <Ionicons name="person-outline" size={22} color="#d0d5da" />
                    <Text style={styles.profileDetailText}>{student.name}</Text>
                  </View>
                  <View style={styles.profileDetailRow}>
                    <Ionicons name="call-outline" size={22} color="#d0d5da" />
                    <View style={styles.profileDetailContent}>
                      {student.contacts && student.contacts.length > 0
                        ? student.contacts.map((contact) => (
                            <Text key={contact.id} style={styles.profileDetailText}>
                              {contact.phone?.phone_number ?? "No phone number"}
                            </Text>
                          ))
                        : <Text style={styles.profileDetailText}>No contacts recorded.</Text>}
                    </View>
                  </View>
                  <Text style={[styles.profileSectionTitle, styles.profileEducationTitle]}>
                    Education
                  </Text>
                  <View style={styles.profileDetailRow}>
                    <Ionicons name="school-outline" size={22} color="#d0d5da" />
                    <View style={styles.profileDetailContent}>
                      {student.courses.length > 0
                        ? student.courses.map((course) => (
                            <Text key={course.id} style={styles.profileDetailText}>
                              {course.title}
                            </Text>
                          ))
                        : <Text style={styles.profileDetailText}>No courses assigned.</Text>}
                    </View>
                  </View>
                </View>
              ))}
              {students.length === 0 && !loading && <Text style={styles.empty}>No student profile is linked to your account.</Text>}
            </>
          )
        )}

        {section === "Campus Feed" && (
          <>
            {user?.role === "admin" ? (
              <View style={styles.card}>
                <View style={styles.postComposerHeader}>
                  <View style={styles.postComposerIntro}>
                    <Text style={styles.cardTitle}>Administrator updates</Text>
                    <Text style={styles.muted}>Standard users can view and comment on these posts.</Text>
                  </View>
                  <ActionButton
                    label={
                      postComposerOpen
                        ? "Hide form"
                        : editingPost
                          ? "Continue editing"
                          : "Create post"
                    }
                    disabled={busy}
                    onPress={() => setPostComposerOpen((open) => !open)}
                    secondary
                  />
                </View>
                {postComposerOpen && (
                  <View style={styles.postComposerForm}>
                    <Text style={styles.cardTitle}>{editingPost ? "Edit post" : "New post"}</Text>
                    <Field label="Title" value={postTitle} onChangeText={setPostTitle} />
                    <Field label="Write something..." value={postBody} onChangeText={setPostBody} multiline />
                    <Text style={styles.fieldLabel}>Image attachment (optional, max 5 MB)</Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={choosePostAttachment}
                      style={styles.filePicker}
                    >
                      <Text style={styles.filePickerText}>
                        {postAttachment?.fileName ?? "Choose an image"}
                      </Text>
                    </Pressable>
                    <ActionButton
                      label={editingPost ? "Save update" : "Publish post"}
                      disabled={busy}
                      onPress={submitPost}
                    />
                    <ActionButton
                      label="Cancel"
                      onPress={resetPostForm}
                      disabled={busy}
                      secondary
                    />
                  </View>
                )}
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Administrator announcements</Text>
                <Text style={styles.muted}>You can read and comment on administrator posts.</Text>
              </View>
            )}
            <View style={styles.searchRow}>
              <View style={styles.searchInput}>
                <Field label="Search campus updates" value={postSearch} onChangeText={setPostSearch} />
              </View>
              <ActionButton label="Search" onPress={searchPosts} disabled={loading} />
            </View>
            {posts.map((post) => (
              <View
                key={post.id}
                style={[
                  styles.listCard,
                  openPostMenuId === post.id && styles.postCardMenuOpen,
                ]}
              >
                <View style={styles.postCardHeader}>
                  <View style={styles.postAuthorRow}>
                    <View style={styles.postAvatar}>
                      <Ionicons name="person" size={19} color="#dcecff" />
                    </View>
                    <View style={styles.postAuthorInfo}>
                      <Text style={styles.postAuthorName}>
                        {post.author?.name ?? "Unknown author"}
                      </Text>
                      <Text style={styles.postAuthorMeta}>
                        {new Date(post.created_at).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}
                      </Text>
                    </View>
                  </View>
                  {user?.role === "admin" ? (
                    <View style={styles.postMenuAnchor}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Actions for ${post.title}`}
                        accessibilityState={{ expanded: openPostMenuId === post.id }}
                        disabled={busy}
                        onPress={() =>
                          setOpenPostMenuId((openId) => openId === post.id ? null : post.id)
                        }
                        style={styles.accountMenuTrigger}
                      >
                        <Ionicons name="ellipsis-horizontal" size={22} color="#eee" />
                      </Pressable>
                      {openPostMenuId === post.id ? (
                        <View style={styles.postMenu}>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                              setOpenPostMenuId(null);
                              editPost(post);
                            }}
                            style={styles.accountMenuItem}
                          >
                            <Text style={styles.accountMenuText}>Edit</Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                              setOpenPostMenuId(null);
                              removePost(post);
                            }}
                            style={styles.accountMenuItem}
                          >
                            <Text style={styles.accountMenuText}>Delete</Text>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
                <Text style={styles.listTitle}>{post.title}</Text>
                <Text style={styles.postBody}>{post.body}</Text>
                {post.attachment_url ? (
                  <ImageBackground
                    accessibilityLabel="Post attachment"
                    source={{ uri: post.attachment_url }}
                    style={styles.postAttachment}
                    imageStyle={styles.postAttachmentImage}
                  />
                ) : null}
                <Text style={styles.fieldLabel}>Comments</Text>
                {post.comments.map((comment) => (
                  <Text key={comment.id} style={styles.comment}>
                    {comment.body}
                  </Text>
                ))}
                <Field
                  label="Write a comment..."
                  value={commentDrafts[post.id] ?? ""}
                  onChangeText={(value) =>
                    setCommentDrafts((drafts) => ({ ...drafts, [post.id]: value }))
                  }
                />
                <ActionButton
                  label="Add comment"
                  disabled={busy}
                  secondary
                  onPress={() =>
                    submitAction(
                      () => api.createComment(token, post.id, commentDrafts[post.id] ?? ""),
                      "Comment added.",
                    ).then((created) => {
                      if (created) {
                        setCommentDrafts((drafts) => ({ ...drafts, [post.id]: "" }));
                      }
                    })
                  }
                />
              </View>
            ))}
            {posts.length === 0 && !loading && <Text style={styles.empty}>No campus updates yet.</Text>}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  background: { alignSelf: "stretch", backgroundColor: "#151713", flex: 1, width: "100%" },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(14, 15, 13, 0.75)",
  },
  safeArea: { alignSelf: "stretch", flex: 1, width: "100%" },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  container: { alignSelf: "center", maxWidth: 1050, padding: 20, paddingBottom: 48, width: "100%" },
  authContainer: { alignSelf: "center", flexGrow: 1, justifyContent: "center", maxWidth: 560, padding: 24, width: "100%" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 22 },
  eyebrow: { color: "#75c3ff", fontSize: 13, fontWeight: "700", letterSpacing: 1.2, textTransform: "uppercase" },
  title: { color: "#fff", fontSize: 30, fontWeight: "800", marginTop: 4 },
  subtitle: { color: "#c5c7c3", fontSize: 15, marginTop: 5, marginBottom: 20 },
  tabs: { backgroundColor: "rgba(255,255,255,0.10)", borderColor: "rgba(255,255,255,0.12)", borderRadius: 12, borderWidth: 1, flexDirection: "row", padding: 4, marginBottom: 16 },
  tab: { alignItems: "center", borderRadius: 9, flex: 1, paddingVertical: 11 },
  activeTab: { backgroundColor: "rgba(255,255,255,0.18)" },
  tabText: { color: "#d0d0d0", fontWeight: "600" },
  activeTabText: { color: "#75c3ff" },
  card: { backgroundColor: "rgba(255,255,255,0.09)", borderColor: "rgba(255,255,255,0.18)", borderRadius: 16, borderWidth: 1, padding: 18, marginBottom: 16, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 16, elevation: 8 },
  listCard: { backgroundColor: "rgba(255,255,255,0.09)", borderColor: "rgba(255,255,255,0.18)", borderRadius: 14, borderWidth: 1, padding: 16, marginBottom: 12 },
  profileDetailsCard: { padding: 22 },
  profileSectionTitle: { color: "#fff", fontSize: 20, fontWeight: "700", marginBottom: 14 },
  profileEducationTitle: { marginTop: 12 },
  profileDetailRow: { alignItems: "flex-start", flexDirection: "row", gap: 14, marginBottom: 14, paddingHorizontal: 8 },
  profileDetailContent: { flex: 1, gap: 6 },
  profileDetailText: { color: "#e1e3e6", fontSize: 15 },
  accountTableViewport: { marginHorizontal: -6, width: "100%" },
  accountTableScroll: { width: "100%" },
  accountTableScrollContent: { flexGrow: 1 },
  accountTable: { borderColor: "rgba(255,255,255,0.2)", borderRadius: 10, borderWidth: 1, minWidth: 650, width: "100%" },
  accountTableHeaderRow: { backgroundColor: "rgba(255,255,255,0.08)" },
  accountTableRow: { alignItems: "stretch", borderBottomColor: "rgba(255,255,255,0.14)", borderBottomWidth: 1, flexDirection: "row", paddingVertical: 10 },
  accountTableRowMenuOpen: { elevation: 20, zIndex: 20 },
  accountTableHeader: { color: "#75c3ff", fontSize: 12, fontWeight: "700", paddingHorizontal: 10 },
  accountTableCell: { flex: 1, justifyContent: "center", paddingHorizontal: 8 },
  accountNameColumn: { flex: 1.1, minWidth: 110 },
  accountEmailColumn: { flex: 1.4, minWidth: 140 },
  accountPhoneColumn: { flex: 1.15, minWidth: 115 },
  accountCoursesColumn: { flex: 1.05, minWidth: 105 },
  accountActionsColumn: { flex: 1, minWidth: 110 },
  accountCellText: { color: "#eee", fontSize: 13 },
  accountActions: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  accountMenuAnchor: { alignItems: "flex-start", position: "relative", width: "100%" },
  accountMenuTrigger: { alignItems: "center", backgroundColor: "rgba(255,255,255,0.12)", borderColor: "rgba(255,255,255,0.24)", borderRadius: 9, borderWidth: 1, height: 36, justifyContent: "center", width: 40 },
  accountMenu: { backgroundColor: "#252821", borderColor: "rgba(255,255,255,0.24)", borderRadius: 9, borderWidth: 1, elevation: 20, left: 46, minWidth: 125, paddingVertical: 4, position: "absolute", top: 0, zIndex: 20 },
  accountMenuItem: { paddingHorizontal: 12, paddingVertical: 9 },
  accountMenuText: { color: "#eee", fontSize: 13, fontWeight: "600" },
  accountMenuItemDisabled: { opacity: 0.45 },
  postComposerHeader: { alignItems: "center", flexDirection: "row", gap: 12, justifyContent: "space-between" },
  postComposerIntro: { flex: 1 },
  postComposerForm: { borderTopColor: "rgba(255,255,255,0.18)", borderTopWidth: 1, marginTop: 16, paddingTop: 16 },
  cardTitle: { color: "#fff", fontSize: 18, fontWeight: "700", marginBottom: 12 },
  listTitle: { color: "#fff", fontSize: 17, fontWeight: "700" },
  field: { marginBottom: 12 },
  fieldLabel: { color: "#e0e0e0", fontSize: 13, fontWeight: "600", marginBottom: 6 },
  input: { backgroundColor: "rgba(255,255,255,0.05)", borderColor: "rgba(255,255,255,0.25)", borderRadius: 10, borderWidth: 1, color: "#fff", fontSize: 15, paddingHorizontal: 12, paddingVertical: 11 },
  passwordInputContainer: { position: "relative" },
  passwordInput: { paddingRight: 44 },
  passwordToggle: { alignItems: "center", bottom: 0, justifyContent: "center", position: "absolute", right: 3, top: 0, width: 40 },
  multiline: { minHeight: 88, textAlignVertical: "top" },
  button: { alignItems: "center", backgroundColor: "#1677ee", borderRadius: 10, marginTop: 4, padding: 13 },
  secondaryButton: { backgroundColor: "rgba(255,255,255,0.12)", borderColor: "rgba(255,255,255,0.28)", borderWidth: 1, paddingHorizontal: 14 },
  disabledButton: { opacity: 0.55 },
  buttonText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  secondaryButtonText: { color: "#fff" },
  modeSwitch: { alignItems: "center", padding: 16 },
  linkText: { color: "#75c3ff", fontWeight: "700" },
  notice: { backgroundColor: "rgba(22,119,238,0.28)", borderRadius: 10, color: "#fff", marginBottom: 14, padding: 12 },
  courseOptions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  questionOptions: { gap: 8, marginBottom: 14 },
  questionOption: { backgroundColor: "rgba(255,255,255,0.05)", borderColor: "rgba(255,255,255,0.25)", borderRadius: 10, borderWidth: 1, padding: 12 },
  courseOption: { backgroundColor: "rgba(255,255,255,0.05)", borderColor: "rgba(255,255,255,0.25)", borderRadius: 20, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 8 },
  selectedCourse: { backgroundColor: "#1677ee", borderColor: "#1677ee" },
  courseOptionText: { color: "#eee", fontWeight: "600" },
  selectedCourseText: { color: "#fff" },
  filePicker: { borderColor: "rgba(255,255,255,0.25)", borderRadius: 10, borderStyle: "dashed", borderWidth: 1, marginBottom: 14, padding: 14 },
  filePickerText: { color: "#d0d0d0" },
  searchRow: { alignItems: "flex-end", flexDirection: "row", gap: 12, marginBottom: 12 },
  searchInput: { flex: 1 },
  postCardHeader: { alignItems: "flex-start", flexDirection: "row", gap: 12, justifyContent: "space-between", marginBottom: 12 },
  postAuthorRow: { alignItems: "center", flex: 1, flexDirection: "row", gap: 10 },
  postAvatar: { alignItems: "center", backgroundColor: "rgba(49,87,200,0.65)", borderColor: "#75c3ff", borderRadius: 22, borderWidth: 1.5, height: 44, justifyContent: "center", width: 44 },
  postAuthorInfo: { flex: 1 },
  postAuthorName: { color: "#fff", fontSize: 15, fontWeight: "700" },
  postAuthorMeta: { color: "#c5c7c3", fontSize: 12, marginTop: 3 },
  postCardMenuOpen: { elevation: 20, zIndex: 20 },
  postMenuAnchor: { alignItems: "flex-end", position: "relative", zIndex: 20 },
  postMenu: { backgroundColor: "#252821", borderColor: "rgba(255,255,255,0.24)", borderRadius: 9, borderWidth: 1, elevation: 20, minWidth: 125, paddingVertical: 4, position: "absolute", right: 0, top: 42, zIndex: 20 },
  postAttachment: { height: 220, marginBottom: 12, width: "100%" },
  postAttachmentImage: { borderRadius: 10, resizeMode: "cover" },
  muted: { color: "#b8b8b8", marginTop: 5 },
  empty: { color: "#c5c7c3", paddingVertical: 20, textAlign: "center" },
  postBody: { color: "#eee", fontSize: 15, lineHeight: 22, marginVertical: 12 },
  comment: { borderLeftColor: "rgba(255,255,255,0.35)", borderLeftWidth: 2, color: "#d0d0d0", marginBottom: 8, paddingLeft: 10 },
  loader: { marginBottom: 14 },
});
